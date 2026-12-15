import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { Bill } from "@plateform/domain";
import { describe, expect, it } from "vitest";
import type { StoredItem } from "../src/engine.js";
import { admin, cassa1, cassa2, cmd, giulia, kitchen, line, marco, newEngine, openBill, openDay, product } from "./helpers.js";

const codeOf = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? "OK" : r.error?.code);

function state(engine: ReturnType<typeof newEngine>) {
  const s = engine.snapshot();
  return {
    bill: (id: string) => s.bills.find((b) => b.id === id) as Bill,
    items: (billId: string) => s.items.filter((i) => i.billId === billId) as StoredItem[],
    remaining: (name: string) => s.counters.find((c) => c.productId === product(name).id),
    seq: s.seq,
  };
}

describe("hub engine", () => {
  it("runs a full evening: order → kitchen → serve → pay → close (CORE-01, without print)", () => {
    const e = newEngine();
    const billId = openBill(e, giulia, 1, "Famiglia Rossi");
    const order = e.execute(cmd("order.send", { billId, lines: [line("Acqua", 2), line("Tagliere")] }), giulia);
    expect(order.ok).toBe(true);
    const items = state(e).items(billId);
    expect(items.map((i) => i.status)).toEqual(["SENT", "SENT"]);
    for (const i of items) {
      expect(codeOf(e.execute(cmd("item.transition", { itemId: i.id, action: "start" }), kitchen))).toBe("OK");
      expect(codeOf(e.execute(cmd("item.transition", { itemId: i.id, action: "ready" }), kitchen))).toBe("OK");
      expect(codeOf(e.execute(cmd("item.transition", { itemId: i.id, action: "serve" }), giulia))).toBe("OK");
    }
    expect(state(e).bill(billId).lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0)).toBe(1000);
    expect(codeOf(e.execute(cmd("bill.close", { billId }), cassa1))).toBe("BILL_NOT_SETTLED");
    expect(codeOf(e.execute(cmd("payment.register", { billId, paymentId: randomUUID(), method: "CASH", amount: 1000 }), cassa1))).toBe("INVALID_TRANSITION");
    openDay(e, cassa1);
    const pay = e.execute(cmd("payment.register", { billId, paymentId: randomUUID(), method: "CASH", amount: 1000 }), cassa1);
    expect(pay.ok).toBe(true);
    expect(codeOf(e.execute(cmd("bill.close", { billId }), cassa1))).toBe("OK");
    expect(state(e).bill(billId).status).toBe("CLOSED");
  });

  it("is idempotent: the same command twice has one effect", () => {
    const e = newEngine();
    const billId = openBill(e, giulia, 1);
    const c = cmd("order.send", { billId, lines: [line("Lasagne", 2)] });
    const first = e.execute(c, giulia);
    const second = e.execute(c, giulia);
    expect(first.ok && !first.duplicate).toBe(true);
    expect(second.ok && second.duplicate).toBe(true);
    expect(state(e).items(billId)).toHaveLength(1);
    expect(state(e).remaining("Lasagne")?.remaining).toBe(4);
  });

  it("never sells more portions than available (CORE-03)", () => {
    const e = newEngine();
    const b1 = openBill(e, giulia, 1);
    const b2 = openBill(e, marco, 7);
    expect(codeOf(e.execute(cmd("order.send", { billId: b1, lines: [line("Lasagne", 4)] }), giulia))).toBe("OK");
    const late = e.execute(cmd("order.send", { billId: b2, lines: [line("Lasagne", 4), line("Acqua")] }), marco);
    expect(codeOf(late)).toBe("INSUFFICIENT_PORTIONS");
    // Whole order rejected: no water sent either.
    expect(state(e).items(b2)).toHaveLength(0);
    expect(codeOf(e.execute(cmd("order.send", { billId: b2, lines: [line("Lasagne", 2)] }), marco))).toBe("OK");
    expect(state(e).remaining("Lasagne")).toMatchObject({ remaining: 0, soldOut: true });
    expect(codeOf(e.execute(cmd("order.send", { billId: b1, lines: [line("Lasagne", 1)] }), giulia))).toBe("SOLD_OUT");
  });

  it("a waiter sees but cannot change a table not assigned to them (CORE-04)", () => {
    const e = newEngine();
    const billId = openBill(e, giulia, 1);
    const r = e.execute(cmd("order.send", { billId, lines: [line("Acqua")] }), marco);
    expect(codeOf(r)).toBe("FORBIDDEN");
    expect(!r.ok && r.error.message).toContain("Tavolo 1");
    expect(codeOf(e.execute(cmd("bill.open", { billId: randomUUID(), tableId: null, name: "Banco", covers: 0 }), marco))).toBe("OK");
    expect(codeOf(e.execute(cmd("bill.open", { billId: randomUUID(), tableId: null, name: "Banco", covers: 0 }), kitchen))).toBe("FORBIDDEN");
    expect(codeOf(e.execute(cmd("bill.request", { billId }), marco))).toBe("FORBIDDEN");
    expect(codeOf(e.execute(cmd("order.send", { billId, lines: [line("Acqua")] }), admin))).toBe("OK");
  });

  it("holds later courses until the waiter fires them", () => {
    const e = newEngine();
    const billId = openBill(e, giulia, 2);
    e.execute(cmd("order.send", { billId, lines: [line("Tagliere"), line("Lasagne"), line("Tiramisù")] }), giulia);
    const status = () => Object.fromEntries(state(e).items(billId).map((i) => [i.name, i.status]));
    expect(status()).toMatchObject({ "Tagliere di salumi e formaggi": "SENT", "Lasagne alla bolognese": "HELD", "Tiramisù": "HELD" });
    const held = state(e).items(billId).find((i) => i.status === "HELD");
    expect(codeOf(e.execute(cmd("item.transition", { itemId: held?.id, action: "start" }), kitchen))).toBe("INVALID_TRANSITION");
    expect(codeOf(e.execute(cmd("course.fire", { billId, course: 2 }), marco))).toBe("FORBIDDEN");
    expect(codeOf(e.execute(cmd("course.fire", { billId, course: 2 }), giulia))).toBe("OK");
    expect(status()).toMatchObject({ "Lasagne alla bolognese": "SENT", "Tiramisù": "HELD" });
    const sentAt = Object.fromEntries(state(e).items(billId).map((i) => [i.name, i.sentAt]));
    expect(sentAt["Lasagne alla bolognese"]).toMatch(/^\d{4}-/);
    expect(sentAt["Tiramisù"]).toBeNull();
    // Items added later for an already fired course go straight to the kitchen.
    e.execute(cmd("order.send", { billId, lines: [line("Pizzoccheri")] }), giulia);
    expect(status()["Pizzoccheri della Valtellina"]).toBe("SENT");
  });

  it("cancel before the kitchen starts gives portions back; after, only admin (CORE-05)", () => {
    const e = newEngine();
    const billId = openBill(e, giulia, 1);
    e.execute(cmd("order.send", { billId, lines: [line("Lasagne", 2, { course: 1 }), line("Costine", 1, { course: 1 })] }), giulia);
    const [lasagne, costine] = state(e).items(billId);
    expect(codeOf(e.execute(cmd("item.transition", { itemId: lasagne?.id, action: "cancel", reason: "errore" }), giulia))).toBe("OK");
    expect(state(e).remaining("Lasagne")?.remaining).toBe(6);
    expect(state(e).bill(billId).lines.find((l) => l.id === lasagne?.id)?.voided).toBe(true);
    e.execute(cmd("item.transition", { itemId: costine?.id, action: "start" }), kitchen);
    expect(codeOf(e.execute(cmd("item.transition", { itemId: costine?.id, action: "cancel", reason: "x" }), giulia))).toBe("FORBIDDEN");
    expect(codeOf(e.execute(cmd("item.transition", { itemId: costine?.id, action: "cancel", reason: "cliente andato" }), admin))).toBe("OK");
    expect(state(e).remaining("Costine")?.remaining).toBe(24);
    expect(codeOf(e.execute(cmd("item.transition", { itemId: costine?.id, action: "cancel", reason: "x" }), marco))).toBe("FORBIDDEN");
  });

  it("two cash desks cannot pay the same dishes twice (CORE-02)", () => {
    const e = newEngine();
    const billId = openBill(e, giulia, 1);
    e.execute(cmd("order.send", { billId, lines: [line("Salamella", 2), line("Coca", 2)] }), giulia);
    openDay(e, cassa1);
    const bill = state(e).bill(billId);
    const salamella = bill.lines[0];
    const alloc = [{ lineId: salamella?.id, quantity: 2 }];
    const pay = (actor: typeof cassa1, extra = {}) =>
      e.execute(cmd("payment.register", { billId, paymentId: randomUUID(), method: "CASH", amount: 1500, allocations: alloc }, extra), actor);
    expect(codeOf(pay(cassa1, { expectedVersion: bill.version }))).toBe("OK");
    expect(codeOf(pay(cassa2, { expectedVersion: bill.version }))).toBe("VERSION_CONFLICT");
    expect(codeOf(pay(cassa2))).toBe("ALREADY_PAID");
    expect(codeOf(e.execute(cmd("payment.register", { billId, paymentId: randomUUID(), method: "CASH", amount: 500 }), giulia))).toBe("FORBIDDEN");
  });

  it("prices variants on the hub and rejects invalid choices", () => {
    const e = newEngine();
    const billId = openBill(e, giulia, 1);
    const pasta = product("Pasta al pomodoro");
    const sg = pasta.variantGroups[0]?.options.find((o) => o.name === "Senza glutine");
    expect(codeOf(e.execute(cmd("order.send", { billId, lines: [line("Pasta al pomodoro")] }), giulia))).toBe("INVALID_ARGUMENT");
    expect(codeOf(e.execute(cmd("order.send", { billId, lines: [line("Pasta al pomodoro", 1, { variantIds: [randomUUID()] })] }), giulia))).toBe("INVALID_ARGUMENT");
    expect(codeOf(e.execute(cmd("order.send", { billId, lines: [line("Bruschette", 1, { removed: ["cipolla"] })] }), giulia))).toBe("INVALID_ARGUMENT");
    expect(codeOf(e.execute(cmd("order.send", { billId, lines: [line("Pasta al pomodoro", 2, { variantIds: [sg?.id] }), line("Bruschette", 1, { removed: ["aglio"], note: "ben tostate" })] }), giulia))).toBe("OK");
    const [pastaItem, bruschette] = state(e).items(billId);
    expect(pastaItem).toMatchObject({ unitPrice: 600, variantNames: ["Senza glutine"] });
    expect(bruschette).toMatchObject({ removed: ["aglio"], note: "ben tostate" });
  });

  it("rejects commands of disabled modules and module changes from the hub (CFG-01)", () => {
    const e = newEngine();
    const billId = openBill(e, giulia, 1);
    e.execute(cmd("order.send", { billId, lines: [line("Acqua")] }), giulia);
    const tip = e.execute(cmd("payment.register", { billId, paymentId: randomUUID(), method: "CASH", amount: 100, tip: 50 }), cassa1);
    expect(codeOf(tip)).toBe("MODULE_DISABLED");
    expect(codeOf(e.execute(cmd("module.setEnabled", { module: "TIPS", enabled: true }), admin))).toBe("FORBIDDEN");
  });

  it("kitchen can mark sold out; waiters cannot", () => {
    const e = newEngine();
    const id = product("Salamella").id;
    expect(codeOf(e.execute(cmd("product.setSoldOut", { productId: id, soldOut: true }), giulia))).toBe("FORBIDDEN");
    expect(codeOf(e.execute(cmd("product.setSoldOut", { productId: id, soldOut: true }), kitchen))).toBe("OK");
    const billId = openBill(e, giulia, 1);
    expect(codeOf(e.execute(cmd("order.send", { billId, lines: [line("Salamella")] }), giulia))).toBe("SOLD_OUT");
  });

  it("rejects malformed commands and unknown entities", () => {
    const e = newEngine();
    expect(codeOf(e.execute({ type: "order.send" }, giulia))).toBe("INVALID_ARGUMENT");
    expect(codeOf(e.execute(cmd("bill.request", { billId: randomUUID() }), giulia))).toBe("NOT_FOUND");
    const billId = openBill(e, giulia, 1);
    expect(codeOf(e.execute(cmd("bill.open", { billId, tableId: null, name: "x", covers: 1 }), giulia))).toBe("INVALID_ARGUMENT");
    expect(codeOf(e.execute(cmd("order.send", { billId, lines: [{ ...line("Acqua"), productId: randomUUID() }] }), giulia))).toBe("NOT_FOUND");
    expect(codeOf(e.execute(cmd("bill.request", { billId }), giulia))).toBe("OK");
  });

  it("keeps every confirmed operation across a restart, outbox in order (LAN-02)", () => {
    const path = join(tmpdir(), `hub-${randomUUID()}.sqlite`);
    try {
      const e1 = newEngine(path);
      const billId = openBill(e1, giulia, 3);
      const c = cmd("order.send", { billId, lines: [line("Costine", 3)] });
      e1.execute(c, giulia);
      const seqBefore = state(e1).seq;
      const e2 = newEngine(path); // same file, as after a hub restart
      expect(state(e2).items(billId)).toHaveLength(1);
      expect(state(e2).remaining("Costine")?.remaining).toBe(22);
      expect(e2.execute(c, giulia)).toMatchObject({ ok: true, duplicate: true });
      e2.execute(cmd("bill.request", { billId }), giulia);
      const outbox = e2.pendingOutbox();
      expect(outbox.map((o) => o.seq)).toEqual([...outbox.map((o) => o.seq)].sort((a, b) => a - b));
      expect(state(e2).seq).toBe(seqBefore + 1);
    } finally {
      rmSync(path, { force: true });
      rmSync(`${path}-wal`, { force: true });
      rmSync(`${path}-shm`, { force: true });
    }
  });
});
