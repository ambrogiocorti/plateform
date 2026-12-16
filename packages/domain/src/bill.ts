import {
  allocate,
  cents,
  min,
  multiply,
  percentOf,
  sum,
  ZERO,
  type Cents,
} from "./money.js";
import { canTakePayments, isAdmin, type Actor } from "./roles.js";
import { err, ok, type Result } from "./result.js";

/**
 * A bill ("conto"). A table may have several bills; counter sales use a bill
 * without table.
 *
 *   OPEN ─▶ BILL_REQUESTED ─▶ PARTIALLY_PAID ─▶ PAID ─▶ CLOSED
 *
 * Status is derived from the amounts after every change, except CLOSED which
 * is explicit. Closing requires zero due; forced close and reopen are admin
 * only, with a reason.
 */
export const BILL_STATUSES = ["OPEN", "BILL_REQUESTED", "PARTIALLY_PAID", "PAID", "CLOSED"] as const;
export type BillStatus = (typeof BILL_STATUSES)[number];

export const PAYMENT_METHODS = ["CASH", "CARD", "SATISPAY"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface BillLine {
  readonly id: string;
  readonly description: string;
  /** Unit price including the price of chosen variants. */
  readonly unitPrice: Cents;
  readonly quantity: number;
  /** Cancelled items stay on the bill for the audit trail but are not charged. */
  readonly voided: boolean;
  /** "Omaggio": offered by the admin. */
  readonly complimentary: boolean;
}

export type Discount =
  | { readonly id: string; readonly kind: "PERCENT"; readonly basisPoints: number; readonly reason: string; readonly appliedBy: string }
  | { readonly id: string; readonly kind: "FIXED"; readonly amount: Cents; readonly reason: string; readonly appliedBy: string };

export interface LineAllocation {
  readonly lineId: string;
  readonly quantity: number;
}

export interface Payment {
  readonly id: string;
  readonly method: PaymentMethod;
  readonly amount: Cents;
  /** Tips are tracked separately and never count towards the bill total. */
  readonly tip: Cents;
  /** Lines paid by this payment ("paga questi piatti"); empty = paid by amount. */
  readonly allocations: readonly LineAllocation[];
  readonly status: "CAPTURED" | "VOIDED";
  /** Card/Satispay are confirmed manually: who attested it. */
  readonly attestedBy: string;
}

export interface Bill {
  readonly id: string;
  readonly tableId: string | null;
  readonly name: string;
  readonly covers: number;
  readonly status: BillStatus;
  readonly lines: readonly BillLine[];
  readonly discounts: readonly Discount[];
  readonly payments: readonly Payment[];
  readonly version: number;
  readonly closeReason?: string;
  /** Counter sales: number called out when the order is ready ("numero di ritiro"). */
  readonly pickupNumber?: number;
}

export interface BillTotals {
  readonly subtotal: Cents;
  readonly discount: Cents;
  readonly total: Cents;
  readonly paid: Cents;
  readonly due: Cents;
  readonly tips: Cents;
}

export function newBill(id: string, tableId: string | null, name: string, covers: number): Bill {
  return {
    id,
    tableId,
    name,
    covers,
    status: "OPEN",
    lines: [],
    discounts: [],
    payments: [],
    version: 1,
  };
}

function chargeable(line: BillLine): boolean {
  return !line.voided && !line.complimentary;
}

function lineAmount(line: BillLine): Cents {
  return chargeable(line) ? multiply(line.unitPrice, line.quantity) : ZERO;
}

function captured(bill: Bill): Payment[] {
  return bill.payments.filter((p) => p.status === "CAPTURED");
}

export function billTotals(bill: Bill): BillTotals {
  const subtotal = sum(bill.lines.map(lineAmount));
  let discount = ZERO;
  for (const d of bill.discounts) {
    discount = cents(discount + (d.kind === "PERCENT" ? percentOf(subtotal, d.basisPoints) : d.amount));
  }
  discount = min(discount, subtotal);
  const total = subtotal - discount;
  const payments = captured(bill);
  const paid = sum(payments.map((p) => p.amount));
  const tips = sum(payments.map((p) => p.tip));
  return { subtotal, discount, total: cents(total), paid, due: cents(total - paid), tips };
}

/** Quantity of each line already covered by captured item-based payments. */
export function paidQuantities(bill: Bill): Map<string, number> {
  const paidQty = new Map<string, number>();
  for (const p of captured(bill)) {
    for (const a of p.allocations) paidQty.set(a.lineId, (paidQty.get(a.lineId) ?? 0) + a.quantity);
  }
  return paidQty;
}

function deriveStatus(bill: Bill, requested: boolean): BillStatus {
  const t = billTotals(bill);
  if (t.paid > 0 && t.due <= 0) return "PAID";
  if (t.paid > 0) return "PARTIALLY_PAID";
  return requested ? "BILL_REQUESTED" : "OPEN";
}

function bump(bill: Bill, changes: Partial<Bill>): Bill {
  const next = { ...bill, ...changes, version: bill.version + 1 };
  const requested = bill.status === "BILL_REQUESTED" || changes.status === "BILL_REQUESTED";
  return next.status === "CLOSED" ? next : { ...next, status: deriveStatus(next, requested) };
}

function notClosed(bill: Bill): Result<void> {
  return bill.status === "CLOSED"
    ? err("BILL_CLOSED", "Il conto è chiuso. Solo l'admin può riaprirlo.")
    : ok(undefined);
}

export function addLines(bill: Bill, lines: readonly BillLine[]): Result<Bill> {
  const open = notClosed(bill);
  if (!open.ok) return open;
  for (const l of lines) {
    if (!Number.isSafeInteger(l.quantity) || l.quantity < 1 || l.unitPrice < 0) {
      return err("INVALID_ARGUMENT", "Riga non valida.", { lineId: l.id });
    }
    if (bill.lines.some((x) => x.id === l.id)) {
      return err("INVALID_ARGUMENT", "Riga già presente.", { lineId: l.id });
    }
  }
  return ok(bump(bill, { lines: [...bill.lines, ...lines] }));
}

/** Marks a line as not charged (its item was cancelled). */
export function voidLine(bill: Bill, lineId: string): Result<Bill> {
  const open = notClosed(bill);
  if (!open.ok) return open;
  const line = bill.lines.find((l) => l.id === lineId);
  if (!line) return err("NOT_FOUND", "Riga non trovata.", { lineId });
  if ((paidQuantities(bill).get(lineId) ?? 0) > 0) {
    return err("ALREADY_PAID", "La riga è già stata pagata: storna prima il pagamento.", { lineId });
  }
  const next = bump(bill, { lines: bill.lines.map((l) => (l.id === lineId ? { ...l, voided: true } : l)) });
  if (billTotals(next).due < 0) {
    return err("AMOUNT_EXCEEDS_DUE", "Il conto risulterebbe pagato più del dovuto: storna prima un pagamento.");
  }
  return ok(next);
}

export function requestBill(bill: Bill): Result<Bill> {
  if (bill.status !== "OPEN") {
    return err("INVALID_TRANSITION", "Il conto è già stato richiesto o pagato.", { status: bill.status });
  }
  return ok(bump(bill, { status: "BILL_REQUESTED" }));
}

/** Discounts and complimentary items: venue admin only, with a reason. */
export function applyDiscount(bill: Bill, discount: Discount, actor: Actor): Result<Bill> {
  if (!isAdmin(actor)) return err("FORBIDDEN", "Sconti e omaggi solo dall'admin di sede.");
  const open = notClosed(bill);
  if (!open.ok) return open;
  if (!discount.reason.trim()) return err("INVALID_ARGUMENT", "Indica il motivo dello sconto.");
  if (discount.kind === "PERCENT" && (discount.basisPoints <= 0 || discount.basisPoints > 10_000)) {
    return err("INVALID_ARGUMENT", "Percentuale di sconto non valida.");
  }
  if (discount.kind === "FIXED" && discount.amount <= 0) {
    return err("INVALID_ARGUMENT", "Importo dello sconto non valido.");
  }
  const next = bump(bill, { discounts: [...bill.discounts, discount] });
  if (billTotals(next).due < 0) {
    return err("AMOUNT_EXCEEDS_DUE", "Lo sconto supera quanto resta da pagare.");
  }
  return ok(next);
}

export function markComplimentary(bill: Bill, lineId: string, actor: Actor): Result<Bill> {
  if (!isAdmin(actor)) return err("FORBIDDEN", "Sconti e omaggi solo dall'admin di sede.");
  const open = notClosed(bill);
  if (!open.ok) return open;
  if (!bill.lines.some((l) => l.id === lineId)) return err("NOT_FOUND", "Riga non trovata.", { lineId });
  if ((paidQuantities(bill).get(lineId) ?? 0) > 0) {
    return err("ALREADY_PAID", "La riga è già stata pagata.", { lineId });
  }
  const next = bump(bill, {
    lines: bill.lines.map((l) => (l.id === lineId ? { ...l, complimentary: true } : l)),
  });
  if (billTotals(next).due < 0) return err("AMOUNT_EXCEEDS_DUE", "L'omaggio supera quanto resta da pagare.");
  return ok(next);
}

/**
 * Amount to charge for a selection of lines ("paga questi piatti"), with the
 * bill-level discount spread proportionally. If the selection covers every
 * unpaid line, it returns exactly what is still due so rounding never leaves
 * a stray cent.
 */
export function amountForLines(bill: Bill, allocations: readonly LineAllocation[]): Result<Cents> {
  const check = validateAllocations(bill, allocations);
  if (!check.ok) return check;
  const totals = billTotals(bill);
  const remainingQty = paidQuantities(bill);
  let coversAll = true;
  for (const line of bill.lines.filter(chargeable)) {
    const left = line.quantity - (remainingQty.get(line.id) ?? 0);
    const selected = allocations.filter((a) => a.lineId === line.id).reduce((n, a) => n + a.quantity, 0);
    if (selected < left) coversAll = false;
  }
  if (coversAll) return ok(totals.due);
  const gross = sum(
    allocations.map((a) => {
      const line = bill.lines.find((l) => l.id === a.lineId);
      return line ? multiply(line.unitPrice, a.quantity) : ZERO;
    }),
  );
  if (totals.subtotal === 0) return ok(ZERO);
  const [share] = allocate(gross, [totals.total, totals.subtotal - totals.total]);
  return ok(min(share ?? ZERO, totals.due));
}

function validateAllocations(bill: Bill, allocations: readonly LineAllocation[]): Result<void> {
  const already = paidQuantities(bill);
  const requested = new Map<string, number>();
  for (const a of allocations) {
    if (!Number.isSafeInteger(a.quantity) || a.quantity < 1) {
      return err("INVALID_ARGUMENT", "Quantità non valida.", { lineId: a.lineId });
    }
    const line = bill.lines.find((l) => l.id === a.lineId);
    if (!line) return err("NOT_FOUND", "Riga non trovata.", { lineId: a.lineId });
    if (!chargeable(line)) {
      return err("INVALID_ARGUMENT", "Questa riga non è da pagare.", { lineId: a.lineId });
    }
    const total = (requested.get(a.lineId) ?? 0) + a.quantity;
    requested.set(a.lineId, total);
    if (total + (already.get(a.lineId) ?? 0) > line.quantity) {
      return err("ALREADY_PAID", `«${line.description}» è già stato pagato.`, { lineId: a.lineId });
    }
  }
  return ok(undefined);
}

export interface PaymentInput {
  readonly id: string;
  readonly method: PaymentMethod;
  readonly amount: Cents;
  readonly tip?: Cents;
  readonly allocations?: readonly LineAllocation[];
}

/**
 * Registers a payment. The same item can never be paid twice, even with
 * several cash desks at once (the hub serialises commands per bill and checks
 * the version). Idempotency: a payment id already present is a no-op.
 */
export function registerPayment(bill: Bill, input: PaymentInput, actor: Actor): Result<Bill> {
  if (!canTakePayments(actor)) return err("FORBIDDEN", "Solo la cassa può registrare pagamenti.");
  if (bill.payments.some((p) => p.id === input.id)) return ok(bill);
  const open = notClosed(bill);
  if (!open.ok) return open;
  const tip = input.tip ?? ZERO;
  if (input.amount <= 0 || tip < 0) return err("INVALID_ARGUMENT", "Importo non valido.");
  const allocations = input.allocations ?? [];
  const valid = validateAllocations(bill, allocations);
  if (!valid.ok) return valid;
  const { due } = billTotals(bill);
  if (input.amount > due) {
    return err("AMOUNT_EXCEEDS_DUE", "L'importo supera quanto resta da pagare.", { due });
  }
  const payment: Payment = {
    id: input.id,
    method: input.method,
    amount: input.amount,
    tip,
    allocations,
    status: "CAPTURED",
    attestedBy: actor.userId,
  };
  return ok(bump(bill, { payments: [...bill.payments, payment] }));
}

/** Storno: allowed while the bill is open; after closing the admin reopens it first. */
export function voidPayment(bill: Bill, paymentId: string, actor: Actor): Result<Bill> {
  if (!canTakePayments(actor)) return err("FORBIDDEN", "Solo la cassa può stornare pagamenti.");
  const open = notClosed(bill);
  if (!open.ok) return open;
  const payment = bill.payments.find((p) => p.id === paymentId);
  if (!payment) return err("NOT_FOUND", "Pagamento non trovato.", { paymentId });
  if (payment.status === "VOIDED") return ok(bill);
  return ok(
    bump(bill, {
      payments: bill.payments.map((p) => (p.id === paymentId ? { ...p, status: "VOIDED" } : p)),
    }),
  );
}

export function closeBill(bill: Bill): Result<Bill> {
  if (bill.status === "CLOSED") return ok(bill);
  const { due } = billTotals(bill);
  if (due !== 0) {
    return err("BILL_NOT_SETTLED", "Il conto non è saldato: resta da pagare.", { due });
  }
  return ok({ ...bill, status: "CLOSED", version: bill.version + 1 });
}

export function forceCloseBill(bill: Bill, actor: Actor, reason: string): Result<Bill> {
  if (!isAdmin(actor)) return err("FORBIDDEN", "Solo l'admin può chiudere un conto non saldato.");
  if (!reason.trim()) return err("INVALID_ARGUMENT", "Indica il motivo della chiusura forzata.");
  if (bill.status === "CLOSED") return err("INVALID_TRANSITION", "Il conto è già chiuso.");
  return ok({ ...bill, status: "CLOSED", closeReason: reason, version: bill.version + 1 });
}

export function reopenBill(bill: Bill, actor: Actor, reason: string): Result<Bill> {
  if (!isAdmin(actor)) return err("FORBIDDEN", "Solo l'admin può riaprire un conto.");
  if (!reason.trim()) return err("INVALID_ARGUMENT", "Indica il motivo della riapertura.");
  if (bill.status !== "CLOSED") return err("INVALID_TRANSITION", "Il conto non è chiuso.");
  const reopened: Bill = { ...bill, status: "OPEN", version: bill.version + 1 };
  return ok({ ...reopened, status: deriveStatus(reopened, false) });
}
