import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { admin, cassa1, cassa2, cmd, giulia, line, newEngine, openBill, openDay, snapshot } from "./helpers.js";

const codeOf = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? "OK" : r.error?.code);
const sale = (lines: unknown[], payments: unknown[]) => cmd("counter.sale", { billId: randomUUID(), lines, payments });
const pay = (method: string, amount: number, tip = 0) => ({ paymentId: randomUUID(), method, amount, tip });

describe("cash desk", () => {
  it("opens the day once, only for cash desk or admin", () => {
    const e = newEngine();
    expect(codeOf(e.execute(cmd("day.open", { dayId: randomUUID(), openingFloat: 5000 }), giulia))).toBe("FORBIDDEN");
    openDay(e, cassa1);
    expect(codeOf(e.execute(cmd("day.open", { dayId: randomUUID(), openingFloat: 5000 }), cassa2))).toBe("INVALID_TRANSITION");
    expect(e.snapshot().day).toMatchObject({ openingFloat: 10000, total: 0 });
  });

  it("counter sale: pay first, pickup numbers in sequence, kitchen gets the order", () => {
    const e = newEngine();
    expect(codeOf(e.execute(sale([line("Salamella")], [pay("CASH", 750)]), cassa1))).toBe("INVALID_TRANSITION");
    openDay(e, cassa1);
    const first = e.execute(sale([line("Salamella"), line("Coca")], [pay("CASH", 1000)]), cassa1);
    const second = e.execute(sale([line("Patatine", 2)], [pay("CARD", 300), pay("CASH", 400)]), cassa2);
    expect(first.ok && second.ok).toBe(true);
    const bills = e.snapshot().bills;
    expect(bills.map((b) => [b.name, b.pickupNumber, b.status])).toEqual([
      ["Ritiro 1", 1, "CLOSED"],
      ["Ritiro 2", 2, "CLOSED"],
    ]);
    expect(e.snapshot().items.every((i) => i.status === "SENT")).toBe(true);
    expect(e.snapshot().day).toMatchObject({ total: 1700, byMethod: { CASH: 1400, CARD: 300, SATISPAY: 0 } });
  });

  it("counter sale is all-or-nothing", () => {
    const e = newEngine();
    openDay(e, cassa1);
    expect(codeOf(e.execute(sale([line("Salamella")], [pay("CASH", 700)]), cassa1))).toBe("INVALID_ARGUMENT");
    expect(codeOf(e.execute(sale([line("Lasagne", 7)], [pay("CASH", 6300)]), cassa1))).toBe("INSUFFICIENT_PORTIONS");
    expect(codeOf(e.execute(sale([line("Coca")], [pay("CASH", 250, 50)]), cassa1))).toBe("MODULE_DISABLED");
    expect(codeOf(e.execute(sale([line("Coca")], [pay("CASH", 250)]), giulia))).toBe("FORBIDDEN");
    const s = e.snapshot();
    expect(s.bills).toHaveLength(0);
    expect(s.items).toHaveLength(0);
    expect(s.day?.total).toBe(0);
    // Pickup number not consumed by failed sales.
    e.execute(sale([line("Coca")], [pay("CASH", 250)]), cassa1);
    expect(e.snapshot().bills[0]?.pickupNumber).toBe(1);
  });

  it("closes the evening with cash count; a difference needs the admin (EVT-01 close)", () => {
    const e = newEngine();
    const dayId = openDay(e, cassa1, 10000);
    e.execute(sale([line("Salamella", 2)], [pay("CASH", 1500)]), cassa1);
    e.execute(sale([line("Coca", 2)], [pay("SATISPAY", 500)]), cassa2);
    const billId = openBill(e, giulia, 1);
    e.execute(cmd("order.send", { billId, lines: [line("Acqua")] }), giulia);
    expect(codeOf(e.execute(cmd("day.close", { dayId, countedCash: 11500 }), cassa1))).toBe("BILL_NOT_SETTLED");
    const voidable = randomUUID();
    e.execute(cmd("payment.register", { billId, paymentId: voidable, method: "CASH", amount: 100 }), cassa1);
    e.execute(cmd("payment.void", { billId, paymentId: voidable }), cassa1);
    expect(e.snapshot().day?.voidedCount).toBe(1);
    e.execute(cmd("payment.register", { billId, paymentId: randomUUID(), method: "CARD", amount: 100 }), cassa1);
    e.execute(cmd("bill.close", { billId }), cassa1);
    expect(codeOf(e.execute(cmd("day.close", { dayId, countedCash: 11450 }), cassa1))).toBe("FORBIDDEN");
    expect(codeOf(e.execute(cmd("day.close", { dayId, countedCash: 11450 }), admin))).toBe("INVALID_ARGUMENT");
    const closed = e.execute(cmd("day.close", { dayId, countedCash: 11450, reason: "resto sbagliato" }), admin);
    expect(closed.ok).toBe(true);
    if (closed.ok) {
      expect(closed.events[0]?.payload).toMatchObject({
        day: { summary: { expectedCash: 11500, difference: -50, total: 2100, byMethod: { CASH: 1500, CARD: 100, SATISPAY: 500 } } },
      });
    }
    expect(e.snapshot().day).toBeNull();
    expect(codeOf(e.execute(cmd("day.close", { dayId, countedCash: 0 }), admin))).toBe("NOT_FOUND");
  });

  it("refuses card payments when the module is off", () => {
    const e = newEngine();
    const off = { ...snapshot, version: 2, enabledModules: snapshot.enabledModules.filter((m) => m !== "CARD_AND_SATISPAY") };
    expect(e.applyConfig(off).ok).toBe(true);
    openDay(e, cassa1);
    expect(codeOf(e.execute(sale([line("Coca")], [pay("CARD", 250)]), cassa1))).toBe("MODULE_DISABLED");
  });
});
