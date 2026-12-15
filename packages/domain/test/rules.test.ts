import { describe, expect, it } from "vitest";
import {
  canManageTable,
  canTakePayments,
  checkVersion,
  EVENT_PROFILE_DEFAULTS,
  isVisibleInShift,
  MODULES,
  moduleStatus,
  releasePortions,
  requireModule,
  reservePortions,
  setModuleEnabled,
  setPortions,
  setSoldOut,
  type Actor,
  type ModuleState,
  type PortionCounter,
} from "../src/index.js";

const waiter: Actor = { userId: "w1", roles: ["WAITER"] };
const admin: Actor = { userId: "a1", roles: ["ADMIN"] };
const cashier: Actor = { userId: "c1", roles: ["CASHIER"] };

describe("permissions", () => {
  it("only the assigned waiter or an admin manages a table (CORE-04)", () => {
    const table = { tableId: "t1", assignedWaiterIds: ["w1", "w2"] };
    expect(canManageTable(waiter, table)).toBe(true);
    expect(canManageTable({ userId: "w3", roles: ["WAITER"] }, table)).toBe(false);
    expect(canManageTable(admin, table)).toBe(true);
    expect(canManageTable({ userId: "w1", roles: ["CASHIER"] }, table)).toBe(false);
  });

  it("payments need cashier or admin", () => {
    expect(canTakePayments(cashier)).toBe(true);
    expect(canTakePayments(admin)).toBe(true);
    expect(canTakePayments(waiter)).toBe(false);
  });
});

describe("modules (CFG-01)", () => {
  const all = new Set(MODULES);
  const state: ModuleState = { licensed: all, enabled: EVENT_PROFILE_DEFAULTS };

  it("reports status and guards commands", () => {
    expect(moduleStatus(state, "COURSES")).toBe("ACTIVE");
    expect(moduleStatus(state, "HACCP")).toBe("DISABLED");
    expect(requireModule(state, "COURSES").ok).toBe(true);
    const r = requireModule(state, "HACCP");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("MODULE_DISABLED");
  });

  it("cannot enable a module outside the license", () => {
    const limited: ModuleState = { licensed: new Set(["COURSES"]), enabled: new Set() };
    expect(moduleStatus(limited, "PASS")).toBe("NOT_LICENSED");
    const notLicensed = requireModule(limited, "PASS");
    expect(!notLicensed.ok && notLicensed.error.message).toContain("licenza");
    expect(setModuleEnabled(limited, "PASS", true).ok).toBe(false);
    const on = setModuleEnabled(limited, "COURSES", true);
    expect(on.ok && on.value.enabled.has("COURSES")).toBe(true);
    if (on.ok) {
      const off = setModuleEnabled(on.value, "COURSES", false);
      expect(off.ok && off.value.enabled.has("COURSES")).toBe(false);
    }
  });
});

describe("portions (CORE-03)", () => {
  const counter: PortionCounter = { productId: "lasagne", remaining: 2, soldOut: false };

  it("reserves until zero and marks sold out, never negative", () => {
    const first = reservePortions(counter, 1);
    expect(first.ok && first.value.remaining).toBe(1);
    if (!first.ok) return;
    const second = reservePortions(first.value, 1);
    expect(second.ok && second.value.soldOut).toBe(true);
    if (!second.ok) return;
    const third = reservePortions(second.value, 1);
    expect(!third.ok && third.error.code).toBe("SOLD_OUT");
    const tooMany = reservePortions(counter, 3);
    expect(!tooMany.ok && tooMany.error.code).toBe("INSUFFICIENT_PORTIONS");
  });

  it("validates quantities and handles uncounted products", () => {
    expect(reservePortions(counter, 0).ok).toBe(false);
    expect(releasePortions(counter, 1.5).ok).toBe(false);
    const free: PortionCounter = { productId: "acqua", remaining: null, soldOut: false };
    expect(reservePortions(free, 50)).toEqual({ ok: true, value: free });
    expect(releasePortions(free, 1)).toEqual({ ok: true, value: free });
  });

  it("releases, resets and toggles sold out", () => {
    const empty: PortionCounter = { productId: "x", remaining: 0, soldOut: true };
    const back = releasePortions(empty, 2);
    expect(back.ok && back.value).toEqual({ productId: "x", remaining: 2, soldOut: false });
    expect(setPortions(counter, 0)).toEqual({ ok: true, value: { ...counter, remaining: 0, soldOut: true } });
    expect(setPortions(counter, null).ok).toBe(true);
    expect(setPortions(counter, -1).ok).toBe(false);
    expect(setSoldOut(counter, true).soldOut).toBe(true);
  });
});

describe("misc", () => {
  it("checks versions", () => {
    expect(checkVersion(3, 3).ok).toBe(true);
    expect(checkVersion(3, undefined).ok).toBe(true);
    const r = checkVersion(4, 3);
    expect(!r.ok && r.error.code).toBe("VERSION_CONFLICT");
  });

  it("shows categories only in their shifts", () => {
    expect(isVisibleInShift(undefined, "sat")).toBe(true);
    expect(isVisibleInShift({ shiftIds: [] }, "sat")).toBe(true);
    expect(isVisibleInShift({ shiftIds: ["sat"] }, "sat")).toBe(true);
    expect(isVisibleInShift({ shiftIds: ["sat"] }, "sun")).toBe(false);
  });
});
