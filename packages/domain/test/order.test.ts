import { describe, expect, it } from "vitest";
import { isBillable, isVisibleToKitchen, transitionItem, type Actor, type OrderItem } from "../src/index.js";

const waiter: Actor = { userId: "w1", roles: ["WAITER"] };
const kitchen: Actor = { userId: "k1", roles: ["KITCHEN"] };
const admin: Actor = { userId: "a1", roles: ["ADMIN"] };
const runner: Actor = { userId: "r1", roles: ["RUNNER"] };
const cashier: Actor = { userId: "c1", roles: ["CASHIER"] };

const item = (status: OrderItem["status"]): OrderItem => ({
  id: "i1",
  billId: "b1",
  productId: "p1",
  quantity: 1,
  course: 2,
  status,
  version: 1,
});

function code(r: ReturnType<typeof transitionItem>) {
  return r.ok ? "OK" : r.error.code;
}

describe("order item lifecycle", () => {
  it("follows the happy path held → served", () => {
    let current = item("HELD");
    for (const [action, actor] of [
      ["fire", waiter],
      ["start", kitchen],
      ["ready", kitchen],
      ["serve", runner],
    ] as const) {
      const r = transitionItem(current, action, actor);
      expect(r.ok).toBe(true);
      if (r.ok) current = r.value;
    }
    expect(current.status).toBe("SERVED");
    expect(current.version).toBe(5);
  });

  it("lets drinks go straight from sent to ready", () => {
    expect(code(transitionItem(item("SENT"), "ready", kitchen))).toBe("OK");
  });

  it("rejects invalid transitions and wrong roles", () => {
    expect(code(transitionItem(item("SENT"), "fire", waiter))).toBe("INVALID_TRANSITION");
    expect(code(transitionItem(item("HELD"), "fire", kitchen))).toBe("FORBIDDEN");
    expect(code(transitionItem(item("HELD"), "start", kitchen))).toBe("INVALID_TRANSITION");
    expect(code(transitionItem(item("SENT"), "start", waiter))).toBe("FORBIDDEN");
    expect(code(transitionItem(item("SERVED"), "ready", kitchen))).toBe("INVALID_TRANSITION");
    expect(code(transitionItem(item("SENT"), "ready", waiter))).toBe("FORBIDDEN");
    expect(code(transitionItem(item("SENT"), "serve", runner))).toBe("INVALID_TRANSITION");
    expect(code(transitionItem(item("READY"), "serve", kitchen))).toBe("FORBIDDEN");
    expect(code(transitionItem(item("READY"), "serve", admin))).toBe("OK");
  });

  it("waiter cancels alone until the kitchen starts (CORE-05)", () => {
    expect(code(transitionItem(item("SENT"), "cancel", waiter, { reason: "errore" }))).toBe("OK");
    expect(code(transitionItem(item("HELD"), "cancel", waiter, { reason: "errore" }))).toBe("OK");
    expect(code(transitionItem(item("SENT"), "cancel", waiter))).toBe("INVALID_ARGUMENT");
    expect(code(transitionItem(item("SENT"), "cancel", cashier, { reason: "x" }))).toBe("FORBIDDEN");
    expect(code(transitionItem(item("IN_PREPARATION"), "cancel", waiter, { reason: "x" }))).toBe("FORBIDDEN");
    const byAdmin = transitionItem(item("IN_PREPARATION"), "cancel", admin, { reason: "cliente andato via" });
    expect(byAdmin.ok && byAdmin.value.cancelReason).toBe("cliente andato via");
    expect(code(transitionItem(item("SERVED"), "cancel", admin, { reason: "x" }))).toBe("INVALID_TRANSITION");
  });

  it("tracks returned dishes; economic cancel needs admin", () => {
    expect(code(transitionItem(item("SERVED"), "return", waiter))).toBe("INVALID_ARGUMENT");
    expect(code(transitionItem(item("SERVED"), "return", cashier, { reason: "freddo" }))).toBe("FORBIDDEN");
    expect(code(transitionItem(item("READY"), "return", waiter, { reason: "freddo" }))).toBe("INVALID_TRANSITION");
    const returned = transitionItem(item("SERVED"), "return", waiter, { reason: "freddo" });
    expect(returned.ok && returned.value.status).toBe("RETURNED");
    if (returned.ok) {
      expect(code(transitionItem(returned.value, "cancel", waiter, { reason: "x" }))).toBe("FORBIDDEN");
      expect(code(transitionItem(returned.value, "cancel", admin, { reason: "x" }))).toBe("OK");
    }
  });

  it("classifies statuses", () => {
    expect(isBillable("CANCELLED")).toBe(false);
    expect(isBillable("RETURNED")).toBe(true);
    expect(isVisibleToKitchen("HELD")).toBe(false);
    expect(isVisibleToKitchen("IN_PREPARATION")).toBe(true);
  });
});
