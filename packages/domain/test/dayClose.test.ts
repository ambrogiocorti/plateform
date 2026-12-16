import { describe, expect, it } from "vitest";
import { cents, closeDay, summarisePayments, type Actor, type LoggedPayment } from "../src/index.js";

const cashier: Actor = { userId: "c1", roles: ["CASHIER"] };
const admin: Actor = { userId: "a1", roles: ["ADMIN"] };
const p = (method: LoggedPayment["method"], amount: number, extra: Partial<LoggedPayment> = {}): LoggedPayment => ({
  paymentId: `${method}${amount}`,
  method,
  amount: cents(amount),
  tip: cents(0),
  voided: false,
  operatorId: "c1",
  ...extra,
});

const payments = [
  p("CASH", 2500),
  p("CASH", 1200, { tip: cents(100) }),
  p("CARD", 4000, { tip: cents(300), operatorId: "c2" }),
  p("SATISPAY", 900),
  p("CASH", 999, { voided: true }),
];

describe("day close", () => {
  it("summarises takings per method and operator, excluding voided", () => {
    const s = summarisePayments(payments);
    expect(s.byMethod).toEqual({ CASH: 3700, CARD: 4000, SATISPAY: 900 });
    expect(s.total).toBe(8600);
    expect(s.tips).toBe(400);
    expect(s.cashTips).toBe(100);
    expect(s.byOperator).toEqual({ c1: 4600, c2: 4000 });
    expect(s.voidedCount).toBe(1);
  });

  it("closes when the count matches (float + cash + cash tips)", () => {
    const r = closeDay(payments, { openingFloat: cents(10000), countedCash: cents(13800) }, cashier);
    expect(r.ok && r.value).toMatchObject({ expectedCash: 13800, difference: 0, approvedBy: null, reason: null });
  });

  it("a difference needs an admin and a reason", () => {
    const input = { openingFloat: cents(10000), countedCash: cents(13750) };
    const byCashier = closeDay(payments, input, cashier);
    expect(!byCashier.ok && byCashier.error.code).toBe("FORBIDDEN");
    expect(closeDay(payments, input, admin).ok).toBe(false);
    const r = closeDay(payments, { ...input, reason: "resto sbagliato" }, admin);
    expect(r.ok && r.value).toMatchObject({ difference: -50, approvedBy: "a1", reason: "resto sbagliato" });
  });

  it("validates role and amounts", () => {
    expect(closeDay([], { openingFloat: cents(0), countedCash: cents(0) }, { userId: "w", roles: ["WAITER"] }).ok).toBe(false);
    expect(closeDay([], { openingFloat: cents(-1), countedCash: cents(0) }, cashier).ok).toBe(false);
  });
});
