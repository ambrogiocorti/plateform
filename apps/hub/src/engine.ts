import { ConfigSnapshot, parseCommand, type Command } from "@plateform/contracts";
import {
  addLines,
  billTotals,
  canManageTable,
  canTakePayments,
  cents,
  checkVersion,
  closeBill,
  closeDay,
  err,
  hasRole,
  isAdmin,
  newBill,
  ok,
  registerPayment,
  releasePortions,
  requestBill,
  requireModule,
  reservePortions,
  setSoldOut,
  summarisePayments,
  transitionItem,
  voidLine,
  voidPayment,
  type Actor,
  type Bill,
  type BillLine,
  type LoggedPayment,
  type PaymentMethod,
  type ModuleState,
  type OrderItem,
  type PortionCounter,
  type Result,
} from "@plateform/domain";
import { getGeneration, transaction, type Db } from "./db.js";

export interface HubEvent {
  readonly type: string;
  readonly payload: Record<string, unknown>;
}

export interface CommittedEvent extends HubEvent {
  readonly seq: number;
}

export type ExecuteResult =
  | { ok: true; commandId: string; duplicate: boolean; events: CommittedEvent[] }
  | { ok: false; commandId: string | null; error: { code: string; message: string; details?: Record<string, unknown> } };

/** Order item as stored on the hub: domain item + what the kitchen needs to read. */
export interface StoredItem extends OrderItem {
  readonly name: string;
  readonly variantNames: readonly string[];
  readonly removed: readonly string[];
  readonly note: string;
  readonly unitPrice: number;
  /** When the item reached the kitchen (hub clock); null while held. */
  readonly sentAt: string | null;
}

type Snapshot = ConfigSnapshot;

/**
 * The hub's command engine: the only writer of service state for the venue.
 * Each command: validate → idempotency check → domain rules → persist state,
 * outbox events and idempotency record in one transaction.
 */
export class Engine {
  constructor(private readonly db: Db) {}

  /** Same SQLite handle, for the auth tables (devices, sessions, PIN). */
  database(): Db {
    return this.db;
  }

  /* ---------------------------- configuration --------------------------- */

  applyConfig(input: unknown): Result<number> {
    const parsed = ConfigSnapshot.safeParse(input);
    if (!parsed.success) return err("INVALID_ARGUMENT", "Configurazione non valida.", { issues: parsed.error.issues.length });
    const snap = parsed.data;
    transaction(this.db, () => {
      this.db
        .prepare("INSERT INTO config (id, version, data) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET version = excluded.version, data = excluded.data")
        .run(snap.version, JSON.stringify(snap));
      for (const p of snap.products) {
        const exists = this.db.prepare("SELECT 1 FROM counters WHERE product_id = ?").get(p.id);
        if (!exists) {
          const counter: PortionCounter = { productId: p.id, remaining: p.portions, soldOut: p.portions === 0 };
          this.db.prepare("INSERT INTO counters (product_id, data) VALUES (?, ?)").run(p.id, JSON.stringify(counter));
        }
      }
      return { value: undefined, rollback: false };
    });
    return ok(snap.version);
  }

  config(): Snapshot | null {
    const row = this.db.prepare("SELECT data FROM config WHERE id = 1").get() as { data: string } | undefined;
    return row ? (JSON.parse(row.data) as Snapshot) : null;
  }

  private modules(cfg: Snapshot): ModuleState {
    return { enabled: new Set(cfg.enabledModules) };
  }

  /** Authoritative state for (re)connecting clients. */
  snapshot() {
    const bills = (this.db.prepare("SELECT data FROM bills").all() as Array<{ data: string }>).map((r) => JSON.parse(r.data) as Bill);
    const items = (this.db.prepare("SELECT data FROM items").all() as Array<{ data: string }>).map((r) => JSON.parse(r.data) as StoredItem);
    const counters = (this.db.prepare("SELECT data FROM counters").all() as Array<{ data: string }>).map(
      (r) => JSON.parse(r.data) as PortionCounter,
    );
    const seqRow = this.db.prepare("SELECT COALESCE(MAX(seq), 0) AS seq FROM outbox").get() as { seq: number };
    const pending = this.db.prepare("SELECT COUNT(*) AS n FROM outbox WHERE synced_at IS NULL").get() as { n: number };
    return {
      pendingSync: Number(pending.n),
      config: this.config(),
      bills,
      items,
      counters,
      day: this.dayStatus(),
      seq: Number(seqRow.seq),
      generation: getGeneration(this.db),
    };
  }

  /** Events not yet acknowledged by the cloud, in order. */
  pendingOutbox(limit = 500) {
    return this.db
      .prepare("SELECT seq, generation, type, payload, created_at FROM outbox WHERE synced_at IS NULL ORDER BY seq LIMIT ?")
      .all(limit) as Array<{ seq: number; generation: number; type: string; payload: string; created_at: string }>;
  }

  /* ------------------------------ commands ------------------------------ */

  execute(input: unknown, actor: Actor): ExecuteResult {
    const parsed = parseCommand(input);
    if (!parsed.success) {
      const commandId = typeof (input as { commandId?: unknown })?.commandId === "string" ? (input as { commandId: string }).commandId : null;
      return {
        ok: false,
        commandId,
        error: { code: "INVALID_ARGUMENT", message: "Comando non valido.", details: { issues: parsed.error.issues.map((i) => i.path.join(".")) } },
      };
    }
    const cmd = parsed.data;
    const cfg = this.config();
    if (!cfg) return { ok: false, commandId: cmd.commandId, error: { code: "NOT_FOUND", message: "Hub non ancora configurato." } };

    return transaction<ExecuteResult>(this.db, () => {
      const done = this.db.prepare("SELECT result FROM processed_commands WHERE idempotency_key = ?").get(cmd.idempotencyKey) as
        | { result: string }
        | undefined;
      if (done) {
        const previous = JSON.parse(done.result) as ExecuteResult & { ok: true };
        return { value: { ...previous, duplicate: true }, rollback: true };
      }
      const outcome = this.dispatch(cmd, actor, cfg);
      if (!outcome.ok) {
        return { value: { ok: false, commandId: cmd.commandId, error: outcome.error } as ExecuteResult, rollback: true };
      }
      const generation = getGeneration(this.db);
      const now = new Date().toISOString();
      const insert = this.db.prepare(
        "INSERT INTO outbox (generation, type, payload, actor_id, command_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      );
      const events: CommittedEvent[] = outcome.value.map((e) => {
        const r = insert.run(generation, e.type, JSON.stringify(e.payload), actor.userId, cmd.commandId, now);
        return { ...e, seq: Number(r.lastInsertRowid) };
      });
      const result: ExecuteResult = { ok: true, commandId: cmd.commandId, duplicate: false, events };
      this.db
        .prepare("INSERT INTO processed_commands (idempotency_key, command_id, result, created_at) VALUES (?, ?, ?, ?)")
        .run(cmd.idempotencyKey, cmd.commandId, JSON.stringify(result), now);
      return { value: result, rollback: false };
    });
  }

  private dispatch(cmd: Command, actor: Actor, cfg: Snapshot): Result<HubEvent[]> {
    switch (cmd.type) {
      case "bill.open":
        return this.openBill(cmd, actor, cfg);
      case "order.send":
        return this.sendOrder(cmd, actor, cfg);
      case "course.fire":
        return this.fireCourse(cmd, actor, cfg);
      case "item.transition":
        return this.transition(cmd, actor, cfg);
      case "bill.request":
        return this.withBill(cmd.payload.billId, cmd.expectedVersion, (bill) => {
          if (!canTakePayments(actor)) {
            const allowed = this.canOrderOn(bill, actor, cfg);
            if (!allowed.ok) return allowed;
          }
          return requestBill(bill);
        }, "bill.requested");
      case "payment.register":
        return this.pay(cmd, actor, cfg);
      case "payment.void":
      {
        const r = this.withBill(cmd.payload.billId, cmd.expectedVersion, (bill) => voidPayment(bill, cmd.payload.paymentId, actor), "payment.voided");
        if (r.ok) this.db.prepare("UPDATE payments_log SET voided = 1 WHERE payment_id = ?").run(cmd.payload.paymentId);
        return r;
      }
      case "bill.close":
        return this.withBill(cmd.payload.billId, cmd.expectedVersion, (bill) => {
          if (!canTakePayments(actor)) return err("FORBIDDEN", "Solo la cassa può chiudere un conto.");
          return closeBill(bill);
        }, "bill.closed");
      case "product.setSoldOut":
        return this.soldOut(cmd, actor);
      case "counter.sale":
        return this.counterSale(cmd, actor, cfg);
      case "day.open":
        return this.openDay(cmd, actor);
      case "day.close":
        return this.closeDayCmd(cmd, actor);
      case "module.setEnabled":
        return err("FORBIDDEN", "I moduli si attivano dal backoffice online, non dall'hub.");
    }
  }

  /* ------------------------------ helpers ------------------------------- */

  private loadBill(id: string): Bill | null {
    const row = this.db.prepare("SELECT data FROM bills WHERE id = ?").get(id) as { data: string } | undefined;
    return row ? (JSON.parse(row.data) as Bill) : null;
  }

  private saveBill(bill: Bill) {
    this.db
      .prepare("INSERT INTO bills (id, data, version) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, version = excluded.version")
      .run(bill.id, JSON.stringify(bill), bill.version);
  }

  private loadItem(id: string): StoredItem | null {
    const row = this.db.prepare("SELECT data FROM items WHERE id = ?").get(id) as { data: string } | undefined;
    return row ? (JSON.parse(row.data) as StoredItem) : null;
  }

  private saveItem(item: StoredItem) {
    this.db
      .prepare(
        "INSERT INTO items (id, bill_id, data, version) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, version = excluded.version",
      )
      .run(item.id, item.billId, JSON.stringify(item), item.version);
  }

  private loadCounter(productId: string): PortionCounter {
    const row = this.db.prepare("SELECT data FROM counters WHERE product_id = ?").get(productId) as { data: string } | undefined;
    return row ? (JSON.parse(row.data) as PortionCounter) : { productId, remaining: null, soldOut: false };
  }

  private saveCounter(c: PortionCounter) {
    this.db
      .prepare("INSERT INTO counters (product_id, data) VALUES (?, ?) ON CONFLICT(product_id) DO UPDATE SET data = excluded.data")
      .run(c.productId, JSON.stringify(c));
  }

  private currentCourse(billId: string): number | null {
    const row = this.db.prepare("SELECT current_course FROM bill_service WHERE bill_id = ?").get(billId) as
      | { current_course: number }
      | undefined;
    return row ? Number(row.current_course) : null;
  }

  private setCurrentCourse(billId: string, course: number) {
    this.db
      .prepare("INSERT INTO bill_service (bill_id, current_course) VALUES (?, ?) ON CONFLICT(bill_id) DO UPDATE SET current_course = excluded.current_course")
      .run(billId, course);
  }

  private canOrderOn(bill: Bill, actor: Actor, cfg: Snapshot): Result<void> {
    if (bill.tableId === null) {
      return isAdmin(actor) || hasRole(actor, "WAITER", "CASHIER")
        ? ok(undefined)
        : err("FORBIDDEN", "Non puoi ordinare su questo conto.");
    }
    const table = cfg.tables.find((t) => t.id === bill.tableId);
    if (!table) return err("NOT_FOUND", "Tavolo non trovato.");
    return canManageTable(actor, { tableId: table.id, assignedWaiterIds: table.assignedWaiterIds })
      ? ok(undefined)
      : err("FORBIDDEN", `${table.label} non è assegnato a te: puoi vederlo ma non modificarlo.`);
  }

  private withBill(
    billId: string,
    expectedVersion: number | undefined,
    change: (bill: Bill) => Result<Bill>,
    eventType: string,
  ): Result<HubEvent[]> {
    const bill = this.loadBill(billId);
    if (!bill) return err("NOT_FOUND", "Conto non trovato.");
    const v = checkVersion(bill.version, expectedVersion);
    if (!v.ok) return v;
    const next = change(bill);
    if (!next.ok) return next;
    if (next.value === bill) return ok([]);
    this.saveBill(next.value);
    return ok([{ type: eventType, payload: { bill: next.value } }]);
  }

  /* ------------------------------ handlers ------------------------------ */

  private openBill(cmd: Extract<Command, { type: "bill.open" }>, actor: Actor, cfg: Snapshot): Result<HubEvent[]> {
    const { billId, tableId, name, covers } = cmd.payload;
    if (this.loadBill(billId)) return err("INVALID_ARGUMENT", "Conto già esistente.");
    const bill = newBill(billId, tableId, name, covers);
    const allowed = this.canOrderOn(bill, actor, cfg);
    if (!allowed.ok) return allowed;
    this.saveBill(bill);
    return ok([{ type: "bill.opened", payload: { bill } }]);
  }

  private sendOrder(cmd: Extract<Command, { type: "order.send" }>, actor: Actor, cfg: Snapshot): Result<HubEvent[]> {
    const bill = this.loadBill(cmd.payload.billId);
    if (!bill) return err("NOT_FOUND", "Conto non trovato.");
    const v = checkVersion(bill.version, cmd.expectedVersion);
    if (!v.ok) return v;
    const allowed = this.canOrderOn(bill, actor, cfg);
    if (!allowed.ok) return allowed;

    const coursesOn = requireModule(this.modules(cfg), "COURSES").ok;
    const minCourse = Math.min(...cmd.payload.lines.map((l) => l.course));
    let current = this.currentCourse(bill.id);
    if (current === null) {
      current = coursesOn ? minCourse : 9;
      this.setCurrentCourse(bill.id, current);
    }
    const placed = this.placeOrder(bill, cmd.payload.lines, cfg, coursesOn ? current : 9);
    return placed.ok ? ok(placed.value.events) : placed;
  }

  /** Validates, prices and stores order lines; items of courses after `current` are held. */
  private placeOrder(
    bill: Bill,
    orderLines: Extract<Command, { type: "order.send" }>["payload"]["lines"],
    cfg: Snapshot,
    current: number,
  ): Result<{ bill: Bill; events: HubEvent[] }> {
    const items: StoredItem[] = [];
    const lines: BillLine[] = [];
    const counters = new Map<string, PortionCounter>();
    for (const l of orderLines) {
      if (this.loadItem(l.itemId)) return err("INVALID_ARGUMENT", "Piatto già inviato.", { itemId: l.itemId });
      const product = cfg.products.find((p) => p.id === l.productId);
      if (!product) return err("NOT_FOUND", "Piatto non presente nel menu.", { productId: l.productId });

      // Variants are validated and priced on the hub: client prices are never trusted.
      const options = product.variantGroups.flatMap((g) => g.options);
      for (const id of l.variantIds) {
        if (!options.some((o) => o.id === id)) return err("INVALID_ARGUMENT", `Variante non valida per ${product.name}.`);
      }
      for (const g of product.variantGroups) {
        const chosen = g.options.filter((o) => l.variantIds.includes(o.id)).length;
        if (chosen < g.min || chosen > g.max) return err("INVALID_ARGUMENT", `Scelta non valida in «${g.name}» per ${product.name}.`);
      }
      for (const r of l.removed) {
        if (!product.removable.includes(r)) return err("INVALID_ARGUMENT", `«${r}» non si può togliere da ${product.name}.`);
      }
      const unitPrice = product.price + options.filter((o) => l.variantIds.includes(o.id)).reduce((s, o) => s + o.surcharge, 0);

      const counter = counters.get(product.id) ?? this.loadCounter(product.id);
      const reserved = reservePortions(counter, l.quantity);
      if (!reserved.ok) return err(reserved.error.code, `${product.name}: ${reserved.error.message}`, reserved.error.details);
      counters.set(product.id, reserved.value);

      const variantNames = options.filter((o) => l.variantIds.includes(o.id)).map((o) => o.name);
      items.push({
        id: l.itemId,
        billId: bill.id,
        productId: product.id,
        quantity: l.quantity,
        course: l.course,
        status: l.course > current ? "HELD" : "SENT",
        sentAt: l.course > current ? null : new Date().toISOString(),
        version: 1,
        name: product.name,
        variantNames,
        removed: l.removed,
        note: l.note ?? "",
        unitPrice,
      });
      lines.push({
        id: l.itemId,
        description: [product.name, ...variantNames].join(" · "),
        unitPrice: cents(unitPrice),
        quantity: l.quantity,
        voided: false,
        complimentary: false,
      });
    }
    const updated = addLines(bill, lines);
    if (!updated.ok) return updated;
    for (const c of counters.values()) this.saveCounter(c);
    for (const i of items) this.saveItem(i);
    this.saveBill(updated.value);
    return ok({
      bill: updated.value,
      events: [
        { type: "order.sent", payload: { billId: bill.id, items } },
        { type: "bill.updated", payload: { bill: updated.value } },
        ...[...counters.values()].filter((c) => c.remaining !== null).map((c) => ({ type: "portions.changed", payload: { counter: c } })),
      ],
    });
  }

  private fireCourse(cmd: Extract<Command, { type: "course.fire" }>, actor: Actor, cfg: Snapshot): Result<HubEvent[]> {
    const mod = requireModule(this.modules(cfg), "COURSES");
    if (!mod.ok) return mod;
    const bill = this.loadBill(cmd.payload.billId);
    if (!bill) return err("NOT_FOUND", "Conto non trovato.");
    const allowed = this.canOrderOn(bill, actor, cfg);
    if (!allowed.ok) return allowed;
    const rows = this.db.prepare("SELECT data FROM items WHERE bill_id = ?").all(bill.id) as Array<{ data: string }>;
    const fired: StoredItem[] = [];
    for (const r of rows) {
      const item = JSON.parse(r.data) as StoredItem;
      if (item.status !== "HELD" || item.course > cmd.payload.course) continue;
      const next = transitionItem(item, "fire", actor);
      if (!next.ok) return next;
      const stored: StoredItem = { ...item, ...next.value, sentAt: new Date().toISOString() };
      this.saveItem(stored);
      fired.push(stored);
    }
    this.setCurrentCourse(bill.id, Math.max(cmd.payload.course, this.currentCourse(bill.id) ?? 1));
    return ok([{ type: "course.fired", payload: { billId: bill.id, course: cmd.payload.course, items: fired } }]);
  }

  private transition(cmd: Extract<Command, { type: "item.transition" }>, actor: Actor, cfg: Snapshot): Result<HubEvent[]> {
    const item = this.loadItem(cmd.payload.itemId);
    if (!item) return err("NOT_FOUND", "Piatto non trovato.");
    const v = checkVersion(item.version, cmd.expectedVersion);
    if (!v.ok) return v;
    const { action, reason } = cmd.payload;
    const bill = this.loadBill(item.billId);
    if (!bill) return err("NOT_FOUND", "Conto non trovato.");
    if ((action === "cancel" || action === "return") && hasRole(actor, "WAITER") && !isAdmin(actor)) {
      const allowed = this.canOrderOn(bill, actor, cfg);
      if (!allowed.ok) return allowed;
    }
    const next = transitionItem(item, action, actor, reason === undefined ? {} : { reason });
    if (!next.ok) return next;
    const stored: StoredItem = { ...item, ...next.value };
    this.saveItem(stored);
    const events: HubEvent[] = [{ type: "item.changed", payload: { item: stored } }];
    if (action === "cancel") {
      const voided = voidLine(bill, item.id);
      if (!voided.ok) return voided;
      this.saveBill(voided.value);
      events.push({ type: "bill.updated", payload: { bill: voided.value } });
      // Portions come back only if the kitchen had not started the dish.
      if (item.status === "HELD" || item.status === "SENT") {
        const released = releasePortions(this.loadCounter(item.productId), item.quantity);
        if (released.ok) {
          this.saveCounter(released.value);
          if (released.value.remaining !== null) events.push({ type: "portions.changed", payload: { counter: released.value } });
        }
      }
    }
    return ok(events);
  }

  private pay(cmd: Extract<Command, { type: "payment.register" }>, actor: Actor, cfg: Snapshot): Result<HubEvent[]> {
    const p = cmd.payload;
    if (p.method !== "CASH") {
      const mod = requireModule(this.modules(cfg), "CARD_AND_SATISPAY");
      if (!mod.ok) return mod;
    }
    if (p.tip > 0) {
      const mod = requireModule(this.modules(cfg), "TIPS");
      if (!mod.ok) return mod;
    }
    const day = this.openDayRow();
    if (!day) return err("INVALID_TRANSITION", "Apri la cassa (fondo iniziale) prima di incassare.");
    const already = this.db.prepare("SELECT 1 FROM payments_log WHERE payment_id = ?").get(p.paymentId);
    const result = this.withBill(
      p.billId,
      cmd.expectedVersion,
      (bill) =>
        registerPayment(
          bill,
          { id: p.paymentId, method: p.method, amount: cents(p.amount), tip: cents(p.tip), allocations: p.allocations },
          actor,
        ),
      "payment.registered",
    );
    if (result.ok && !already) this.logPayment(p.paymentId, p.billId, day.id, p.method, p.amount, p.tip, actor.userId);
    return result;
  }

  /* ------------------------------ cash desk ------------------------------ */

  private openDayRow(): { id: string; opening_float: number; next_pickup: number } | undefined {
    return this.db.prepare("SELECT id, opening_float, next_pickup FROM days WHERE closed_at IS NULL").get() as
      | { id: string; opening_float: number; next_pickup: number }
      | undefined;
  }

  private logPayment(paymentId: string, billId: string, dayId: string, method: string, amount: number, tip: number, operatorId: string) {
    this.db
      .prepare(
        "INSERT INTO payments_log (payment_id, bill_id, day_id, method, amount, tip, operator_id, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(paymentId, billId, dayId, method, amount, tip, operatorId, new Date().toISOString());
  }

  private openDay(cmd: Extract<Command, { type: "day.open" }>, actor: Actor): Result<HubEvent[]> {
    if (!canTakePayments(actor)) return err("FORBIDDEN", "Solo cassa o admin aprono la cassa.");
    if (this.openDayRow()) return err("INVALID_TRANSITION", "La cassa è già aperta.");
    if (this.db.prepare("SELECT 1 FROM days WHERE id = ?").get(cmd.payload.dayId)) {
      return err("INVALID_ARGUMENT", "Giornata già esistente.");
    }
    const openedAt = new Date().toISOString();
    this.db
      .prepare("INSERT INTO days (id, opened_at, opened_by, opening_float) VALUES (?, ?, ?, ?)")
      .run(cmd.payload.dayId, openedAt, actor.userId, cmd.payload.openingFloat);
    return ok([{ type: "day.opened", payload: { day: { id: cmd.payload.dayId, openedAt, openingFloat: cmd.payload.openingFloat } } }]);
  }

  private dayPayments(dayId: string): LoggedPayment[] {
    const rows = this.db.prepare("SELECT * FROM payments_log WHERE day_id = ? ORDER BY at").all(dayId) as Array<{
      payment_id: string;
      method: PaymentMethod;
      amount: number;
      tip: number;
      voided: number;
      operator_id: string;
    }>;
    return rows.map((r) => ({
      paymentId: r.payment_id,
      method: r.method,
      amount: cents(r.amount),
      tip: cents(r.tip),
      voided: r.voided === 1,
      operatorId: r.operator_id,
    }));
  }

  /** Live figures of the open day, for the cash desk screen. */
  dayStatus() {
    const day = this.openDayRow();
    if (!day) return null;
    return { id: day.id, openingFloat: day.opening_float, ...summarisePayments(this.dayPayments(day.id)) };
  }

  private closeDayCmd(cmd: Extract<Command, { type: "day.close" }>, actor: Actor): Result<HubEvent[]> {
    const day = this.openDayRow();
    if (!day || day.id !== cmd.payload.dayId) return err("NOT_FOUND", "Nessuna cassa aperta con questo identificativo.");
    const unpaid = (this.db.prepare("SELECT data FROM bills").all() as Array<{ data: string }>)
      .map((r) => JSON.parse(r.data) as Bill)
      .filter((b) => b.status !== "CLOSED" && billTotals(b).due > 0);
    if (unpaid.length > 0) {
      return err("BILL_NOT_SETTLED", `Ci sono ${unpaid.length} conti ancora da incassare.`, { bills: unpaid.map((b) => b.name) });
    }
    const input = { openingFloat: cents(day.opening_float), countedCash: cents(cmd.payload.countedCash), ...(cmd.payload.reason ? { reason: cmd.payload.reason } : {}) };
    const summary = closeDay(this.dayPayments(day.id), input, actor);
    if (!summary.ok) return summary;
    const closedAt = new Date().toISOString();
    this.db
      .prepare("UPDATE days SET closed_at = ?, closed_by = ?, summary = ? WHERE id = ?")
      .run(closedAt, actor.userId, JSON.stringify(summary.value), day.id);
    return ok([{ type: "day.closed", payload: { day: { id: day.id, closedAt, closedBy: actor.userId, summary: summary.value } } }]);
  }

  /**
   * Counter sale ("pagamento al banco prima"): bill, order, payment, close and
   * pickup number in one atomic command. Payments must cover the total exactly.
   */
  private counterSale(cmd: Extract<Command, { type: "counter.sale" }>, actor: Actor, cfg: Snapshot): Result<HubEvent[]> {
    const mod = requireModule(this.modules(cfg), "COUNTER_PICKUP");
    if (!mod.ok) return mod;
    if (!canTakePayments(actor)) return err("FORBIDDEN", "Solo la cassa vende al banco.");
    const day = this.openDayRow();
    if (!day) return err("INVALID_TRANSITION", "Apri la cassa (fondo iniziale) prima di incassare.");
    const { billId, lines, payments } = cmd.payload;
    if (this.loadBill(billId)) return err("INVALID_ARGUMENT", "Vendita già registrata.");
    for (const p of payments) {
      if (p.method !== "CASH" && !requireModule(this.modules(cfg), "CARD_AND_SATISPAY").ok) {
        return err("MODULE_DISABLED", "POS e Satispay sono disattivati per la sede.");
      }
      if (p.tip > 0 && !requireModule(this.modules(cfg), "TIPS").ok) return err("MODULE_DISABLED", "Le mance sono disattivate.");
    }
    const number = day.next_pickup;
    const bill: Bill = { ...newBill(billId, null, `Ritiro ${number}`, 0), pickupNumber: number };
    const placed = this.placeOrder(bill, lines, cfg, 9);
    if (!placed.ok) return placed;
    let current = placed.value.bill;
    const total = billTotals(current).total;
    const paidSum = payments.reduce((s, p) => s + p.amount, 0);
    if (paidSum !== total) {
      return err("INVALID_ARGUMENT", "I pagamenti non corrispondono al totale.", { total, paid: paidSum });
    }
    for (const p of payments) {
      const r = registerPayment(current, { id: p.paymentId, method: p.method, amount: cents(p.amount), tip: cents(p.tip) }, actor);
      if (!r.ok) return r;
      current = r.value;
      this.logPayment(p.paymentId, billId, day.id, p.method, p.amount, p.tip, actor.userId);
    }
    const closed = closeBill(current);
    if (!closed.ok) return closed;
    this.saveBill(closed.value);
    this.db.prepare("UPDATE days SET next_pickup = next_pickup + 1 WHERE id = ?").run(day.id);
    return ok([
      ...placed.value.events.filter((e) => e.type !== "bill.updated"),
      { type: "counter.sold", payload: { bill: closed.value, pickupNumber: number } },
    ]);
  }

  private soldOut(cmd: Extract<Command, { type: "product.setSoldOut" }>, actor: Actor): Result<HubEvent[]> {
    if (!isAdmin(actor) && !hasRole(actor, "KITCHEN", "KITCHEN_ADMIN")) {
      return err("FORBIDDEN", "Solo cucina o admin possono segnare un piatto esaurito.");
    }
    const counter = setSoldOut(this.loadCounter(cmd.payload.productId), cmd.payload.soldOut);
    this.saveCounter(counter);
    return ok([{ type: "portions.changed", payload: { counter } }]);
  }
}
