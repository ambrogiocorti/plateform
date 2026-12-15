import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  addLines,
  amountForLines,
  applyDiscount,
  billTotals,
  cents,
  closeBill,
  forceCloseBill,
  markComplimentary,
  newBill,
  registerPayment,
  reopenBill,
  requestBill,
  splitEven,
  voidLine,
  voidPayment,
  type Actor,
  type Bill,
  type BillLine,
  type Result,
} from "../src/index.js";

const cashier: Actor = { userId: "c1", roles: ["CASHIER"] };
const cashier2: Actor = { userId: "c2", roles: ["CASHIER"] };
const admin: Actor = { userId: "a1", roles: ["ADMIN"] };
const waiter: Actor = { userId: "w1", roles: ["WAITER"] };

function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value;
}

function codeOf<T>(r: Result<T>): string {
  return r.ok ? "OK" : r.error.code;
}

const line = (id: string, unitPrice: number, quantity = 1): BillLine => ({
  id,
  description: id,
  unitPrice: cents(unitPrice),
  quantity,
  voided: false,
  complimentary: false,
});

function sampleBill(): Bill {
  return unwrap(
    addLines(newBill("b1", "t1", "Tavolo 4", 4), [
      line("lasagne", 900, 2),
      line("salsiccia", 750, 2),
      line("acqua", 150, 1),
      line("vino", 1200, 1),
    ]),
  );
}

describe("bill totals and status", () => {
  it("computes totals and derives status", () => {
    const bill = sampleBill();
    expect(billTotals(bill)).toMatchObject({ subtotal: 4650, total: 4650, paid: 0, due: 4650 });
    expect(bill.status).toBe("OPEN");
    const requested = unwrap(requestBill(bill));
    expect(requested.status).toBe("BILL_REQUESTED");
    expect(codeOf(requestBill(requested))).toBe("INVALID_TRANSITION");
    const partly = unwrap(registerPayment(requested, { id: "p1", method: "CASH", amount: cents(1000) }, cashier));
    expect(partly.status).toBe("PARTIALLY_PAID");
    const paid = unwrap(registerPayment(partly, { id: "p2", method: "CARD", amount: cents(3650) }, cashier));
    expect(paid.status).toBe("PAID");
    const closed = unwrap(closeBill(paid));
    expect(closed.status).toBe("CLOSED");
    expect(closeBill(closed)).toEqual({ ok: true, value: closed });
  });

  it("validates new lines and refuses changes on closed bills", () => {
    const bill = sampleBill();
    expect(codeOf(addLines(bill, [line("x", 100, 0)]))).toBe("INVALID_ARGUMENT");
    expect(codeOf(addLines(bill, [line("acqua", 100)]))).toBe("INVALID_ARGUMENT");
    const closed = unwrap(forceCloseBill(bill, admin, "test"));
    expect(codeOf(addLines(closed, [line("y", 100)]))).toBe("BILL_CLOSED");
    expect(codeOf(voidLine(closed, "acqua"))).toBe("BILL_CLOSED");
    expect(codeOf(registerPayment(closed, { id: "p", method: "CASH", amount: cents(1) }, cashier))).toBe("BILL_CLOSED");
    expect(codeOf(voidPayment(closed, "p", cashier))).toBe("BILL_CLOSED");
    expect(codeOf(applyDiscount(closed, { id: "d", kind: "FIXED", amount: cents(1), reason: "r", appliedBy: "a1" }, admin))).toBe("BILL_CLOSED");
    expect(codeOf(markComplimentary(closed, "acqua", admin))).toBe("BILL_CLOSED");
  });

  it("adding a line to a paid bill makes it partially paid again", () => {
    const bill = sampleBill();
    const paid = unwrap(registerPayment(bill, { id: "p1", method: "CASH", amount: cents(4650) }, cashier));
    expect(paid.status).toBe("PAID");
    const more = unwrap(addLines(paid, [line("caffe", 100)]));
    expect(more.status).toBe("PARTIALLY_PAID");
    expect(billTotals(more).due).toBe(100);
  });
});

describe("payments (PAY-01, CORE-02)", () => {
  it("pays selected items, never the same item twice", () => {
    const bill = sampleBill();
    const pay1 = unwrap(
      registerPayment(
        bill,
        { id: "p1", method: "CASH", amount: cents(1800), allocations: [{ lineId: "lasagne", quantity: 2 }] },
        cashier,
      ),
    );
    // A second cash desk tries to pay the same lasagne.
    const dup = registerPayment(
      pay1,
      { id: "p2", method: "CARD", amount: cents(900), allocations: [{ lineId: "lasagne", quantity: 1 }] },
      cashier2,
    );
    expect(codeOf(dup)).toBe("ALREADY_PAID");
    // Selecting the same line twice in one payment is also caught.
    expect(
      codeOf(
        registerPayment(
          pay1,
          {
            id: "p3",
            method: "CASH",
            amount: cents(1500),
            allocations: [
              { lineId: "salsiccia", quantity: 2 },
              { lineId: "salsiccia", quantity: 1 },
            ],
          },
          cashier,
        ),
      ),
    ).toBe("ALREADY_PAID");
  });

  it("is idempotent on payment id", () => {
    const bill = sampleBill();
    const once = unwrap(registerPayment(bill, { id: "p1", method: "CASH", amount: cents(500) }, cashier));
    const twice = unwrap(registerPayment(once, { id: "p1", method: "CASH", amount: cents(500) }, cashier));
    expect(twice).toBe(once);
    expect(billTotals(twice).paid).toBe(500);
  });

  it("validates amounts, roles and allocations", () => {
    const bill = sampleBill();
    expect(codeOf(registerPayment(bill, { id: "p", method: "CASH", amount: cents(100) }, waiter))).toBe("FORBIDDEN");
    expect(codeOf(registerPayment(bill, { id: "p", method: "CASH", amount: cents(0) }, cashier))).toBe("INVALID_ARGUMENT");
    expect(codeOf(registerPayment(bill, { id: "p", method: "CASH", amount: cents(1), tip: cents(-1) }, cashier))).toBe("INVALID_ARGUMENT");
    expect(codeOf(registerPayment(bill, { id: "p", method: "CASH", amount: cents(999_999) }, cashier))).toBe("AMOUNT_EXCEEDS_DUE");
    expect(codeOf(registerPayment(bill, { id: "p", method: "CASH", amount: cents(1), allocations: [{ lineId: "nope", quantity: 1 }] }, cashier))).toBe("NOT_FOUND");
    expect(codeOf(registerPayment(bill, { id: "p", method: "CASH", amount: cents(1), allocations: [{ lineId: "acqua", quantity: 0 }] }, cashier))).toBe("INVALID_ARGUMENT");
  });

  it("keeps tips separate from the bill total", () => {
    const bill = sampleBill();
    const paid = unwrap(registerPayment(bill, { id: "p1", method: "CARD", amount: cents(4650), tip: cents(350) }, cashier));
    expect(billTotals(paid)).toMatchObject({ paid: 4650, due: 0, tips: 350 });
  });

  it("voids payments while open (storno)", () => {
    const bill = sampleBill();
    const paid = unwrap(registerPayment(bill, { id: "p1", method: "CASH", amount: cents(4650) }, cashier));
    expect(codeOf(voidPayment(paid, "p1", waiter))).toBe("FORBIDDEN");
    expect(codeOf(voidPayment(paid, "zzz", cashier))).toBe("NOT_FOUND");
    const voided = unwrap(voidPayment(paid, "p1", cashier));
    expect(voided.status).toBe("OPEN");
    expect(billTotals(voided).due).toBe(4650);
    expect(voidPayment(voided, "p1", cashier)).toEqual({ ok: true, value: voided });
  });

  it("splits alla romana, mixed methods, in three passes to the exact cent", () => {
    let bill = sampleBill();
    const shares = splitEven(billTotals(bill).due, 4);
    const methods = ["CASH", "CARD", "SATISPAY", "CASH"] as const;
    shares.forEach((amount, i) => {
      bill = unwrap(registerPayment(bill, { id: `p${i}`, method: methods[i] ?? "CASH", amount }, cashier));
    });
    expect(billTotals(bill).due).toBe(0);
    expect(bill.status).toBe("PAID");
  });

  it("amountForLines spreads the discount and closes exactly on the last selection", () => {
    let bill = sampleBill();
    bill = unwrap(applyDiscount(bill, { id: "d1", kind: "PERCENT", basisPoints: 1000, reason: "volontari", appliedBy: "a1" }, admin));
    const totals = billTotals(bill);
    expect(totals).toMatchObject({ discount: 465, total: 4185 });
    const first = unwrap(amountForLines(bill, [{ lineId: "lasagne", quantity: 2 }]));
    expect(first).toBe(1620); // 1800 − 10%
    bill = unwrap(registerPayment(bill, { id: "p1", method: "CASH", amount: first, allocations: [{ lineId: "lasagne", quantity: 2 }] }, cashier));
    const rest = [
      { lineId: "salsiccia", quantity: 2 },
      { lineId: "acqua", quantity: 1 },
      { lineId: "vino", quantity: 1 },
    ];
    const last = unwrap(amountForLines(bill, rest));
    expect(last).toBe(billTotals(bill).due);
    bill = unwrap(registerPayment(bill, { id: "p2", method: "CARD", amount: last, allocations: rest }, cashier));
    expect(bill.status).toBe("PAID");
    expect(codeOf(amountForLines(bill, [{ lineId: "vino", quantity: 1 }]))).toBe("ALREADY_PAID");
  });

  it("amountForLines handles fully discounted bills", () => {
    let bill = unwrap(addLines(newBill("b", null, "Banco", 0), [line("a", 500), line("b", 500)]));
    bill = unwrap(applyDiscount(bill, { id: "d", kind: "PERCENT", basisPoints: 10_000, reason: "offerto", appliedBy: "a1" }, admin));
    expect(unwrap(amountForLines(bill, [{ lineId: "a", quantity: 1 }]))).toBe(0);
    const empty = newBill("e", null, "Vuoto", 0);
    expect(unwrap(amountForLines(empty, []))).toBe(0);
    const comp = unwrap(markComplimentary(unwrap(addLines(empty, [line("x", 100), line("y", 100)])), "x", admin));
    expect(codeOf(amountForLines(comp, [{ lineId: "x", quantity: 1 }]))).toBe("INVALID_ARGUMENT");
    const zeroPriced = unwrap(addLines(empty, [line("z", 0), line("w", 0)]));
    expect(unwrap(amountForLines(zeroPriced, [{ lineId: "z", quantity: 1 }]))).toBe(0);
  });

  it("property: any sequence of item payments never pays an item twice and never overpays", () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.integer({ min: 1, max: 5000 }), fc.integer({ min: 1, max: 4 })), { minLength: 1, maxLength: 8 }),
        fc.array(fc.tuple(fc.nat(7), fc.integer({ min: 1, max: 4 })), { maxLength: 20 }),
        fc.integer({ min: 0, max: 5000 }),
        (lineSpecs, attempts, discountBp) => {
          let bill = unwrap(
            addLines(
              newBill("b", "t", "T", 2),
              lineSpecs.map(([price, qty], i) => line(`l${i}`, price, qty)),
            ),
          );
          if (discountBp > 0) {
            bill = unwrap(applyDiscount(bill, { id: "d", kind: "PERCENT", basisPoints: discountBp, reason: "r", appliedBy: "a1" }, admin));
          }
          attempts.forEach(([idx, qty], n) => {
            const allocations = [{ lineId: `l${idx % lineSpecs.length}`, quantity: qty }];
            const amount = amountForLines(bill, allocations);
            if (!amount.ok || amount.value <= 0) return;
            const r = registerPayment(bill, { id: `p${n}`, method: "CASH", amount: amount.value, allocations }, cashier);
            if (r.ok) bill = r.value;
          });
          const t = billTotals(bill);
          expect(t.due).toBeGreaterThanOrEqual(0);
          expect(t.paid + t.due).toBe(t.total);
          const paidQty = new Map<string, number>();
          for (const p of bill.payments) for (const a of p.allocations) paidQty.set(a.lineId, (paidQty.get(a.lineId) ?? 0) + a.quantity);
          for (const l of bill.lines) expect(paidQty.get(l.id) ?? 0).toBeLessThanOrEqual(l.quantity);
        },
      ),
    );
  });
});

describe("discounts, complimentary and voided lines", () => {
  it("only admins discount, with a reason and valid values", () => {
    const bill = sampleBill();
    const d = { id: "d", kind: "FIXED" as const, amount: cents(500), reason: "amico", appliedBy: "a1" };
    expect(codeOf(applyDiscount(bill, d, cashier))).toBe("FORBIDDEN");
    expect(codeOf(applyDiscount(bill, { ...d, reason: " " }, admin))).toBe("INVALID_ARGUMENT");
    expect(codeOf(applyDiscount(bill, { ...d, amount: cents(0) }, admin))).toBe("INVALID_ARGUMENT");
    expect(codeOf(applyDiscount(bill, { id: "p", kind: "PERCENT", basisPoints: 0, reason: "r", appliedBy: "a1" }, admin))).toBe("INVALID_ARGUMENT");
    expect(billTotals(unwrap(applyDiscount(bill, d, admin))).total).toBe(4150);
    // Discount larger than subtotal is capped.
    expect(billTotals(unwrap(applyDiscount(bill, { ...d, amount: cents(999_999) }, admin))).total).toBe(0);
    // But it cannot push the bill below what was already paid.
    const paid = unwrap(registerPayment(bill, { id: "p1", method: "CASH", amount: cents(4650) }, cashier));
    expect(codeOf(applyDiscount(paid, d, admin))).toBe("AMOUNT_EXCEEDS_DUE");
  });

  it("marks complimentary items (admin only)", () => {
    const bill = sampleBill();
    expect(codeOf(markComplimentary(bill, "vino", cashier))).toBe("FORBIDDEN");
    expect(codeOf(markComplimentary(bill, "nope", admin))).toBe("NOT_FOUND");
    expect(billTotals(unwrap(markComplimentary(bill, "vino", admin))).total).toBe(3450);
    const paidVino = unwrap(registerPayment(bill, { id: "p", method: "CASH", amount: cents(1200), allocations: [{ lineId: "vino", quantity: 1 }] }, cashier));
    expect(codeOf(markComplimentary(paidVino, "vino", admin))).toBe("ALREADY_PAID");
    const paidAll = unwrap(registerPayment(bill, { id: "p", method: "CASH", amount: cents(4650) }, cashier));
    expect(codeOf(markComplimentary(paidAll, "vino", admin))).toBe("AMOUNT_EXCEEDS_DUE");
  });

  it("voids lines of cancelled items", () => {
    const bill = sampleBill();
    expect(codeOf(voidLine(bill, "nope"))).toBe("NOT_FOUND");
    expect(billTotals(unwrap(voidLine(bill, "acqua"))).total).toBe(4500);
    const paidVino = unwrap(registerPayment(bill, { id: "p", method: "CASH", amount: cents(1200), allocations: [{ lineId: "vino", quantity: 1 }] }, cashier));
    expect(codeOf(voidLine(paidVino, "vino"))).toBe("ALREADY_PAID");
    const paidAll = unwrap(registerPayment(bill, { id: "p", method: "CASH", amount: cents(4650) }, cashier));
    expect(codeOf(voidLine(paidAll, "acqua"))).toBe("AMOUNT_EXCEEDS_DUE");
  });
});

describe("closing and reopening", () => {
  it("closes only when settled; forced close and reopen are admin-only with reason", () => {
    const bill = sampleBill();
    expect(codeOf(closeBill(bill))).toBe("BILL_NOT_SETTLED");
    expect(codeOf(forceCloseBill(bill, cashier, "x"))).toBe("FORBIDDEN");
    expect(codeOf(forceCloseBill(bill, admin, ""))).toBe("INVALID_ARGUMENT");
    const forced = unwrap(forceCloseBill(bill, admin, "cliente andato via"));
    expect(forced).toMatchObject({ status: "CLOSED", closeReason: "cliente andato via" });
    expect(codeOf(forceCloseBill(forced, admin, "x"))).toBe("INVALID_TRANSITION");
    expect(codeOf(reopenBill(forced, cashier, "x"))).toBe("FORBIDDEN");
    expect(codeOf(reopenBill(forced, admin, " "))).toBe("INVALID_ARGUMENT");
    expect(codeOf(reopenBill(bill, admin, "x"))).toBe("INVALID_TRANSITION");
    expect(unwrap(reopenBill(forced, admin, "errore")).status).toBe("OPEN");
    const paid = unwrap(closeBill(unwrap(registerPayment(bill, { id: "p", method: "CASH", amount: cents(4650) }, cashier))));
    expect(unwrap(reopenBill(paid, admin, "storno")).status).toBe("PAID");
  });
});
