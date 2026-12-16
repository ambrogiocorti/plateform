import { describe, expect, it } from "vitest";
import { deviceId, shortHash, uuid } from "../src/hub/ids.js";
import { applyEvents } from "../src/hub/state.js";
import type { HubSnapshot } from "../src/hub/types.js";

const base: HubSnapshot = { day: null, config: null, bills: [], items: [], counters: [], seq: 5, generation: 1, pendingSync: 0 };
const bill = (id: string, version: number) => ({ id, version }) as unknown as HubSnapshot["bills"][number];

describe("hub cache", () => {
  it("applies events in order and replaces only touched entities", () => {
    const start = { ...base, bills: [bill("a", 1), bill("b", 1)] };
    const { state, gap } = applyEvents(start, [
      { seq: 6, type: "bill.updated", payload: { bill: bill("a", 2) } },
      { seq: 7, type: "portions.changed", payload: { counter: { productId: "p", remaining: 3, soldOut: false } } },
      { seq: 8, type: "portions.changed", payload: { counter: { productId: "p", remaining: 2, soldOut: false } } },
    ]);
    expect(gap).toBe(false);
    expect(state.seq).toBe(8);
    expect(state.bills[0]?.version).toBe(2);
    expect(state.bills[1]).toBe(start.bills[1]);
    expect(state.counters).toEqual([{ productId: "p", remaining: 2, soldOut: false }]);
  });

  it("ignores already-applied events and reports gaps", () => {
    expect(applyEvents(base, [{ seq: 5, type: "x", payload: {} }]).state).toBe(base);
    expect(applyEvents(base, [{ seq: 7, type: "x", payload: {} }]).gap).toBe(true);
  });

  it("upserts items from single and list payloads", () => {
    const item = (id: string, status: string) => ({ id, status }) as unknown as HubSnapshot["items"][number];
    const { state } = applyEvents(base, [
      { seq: 6, type: "order.sent", payload: { items: [item("i1", "SENT"), item("i2", "HELD")] } },
      { seq: 7, type: "item.changed", payload: { item: item("i2", "SENT") } },
    ]);
    expect(state.items.map((i) => i.status)).toEqual(["SENT", "SENT"]);
  });
});

describe("ids", () => {
  it("makes valid v4 uuids and a stable device id", () => {
    expect(uuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    expect(deviceId(storage)).toBe(deviceId(storage));
  });

  it("hashes deterministically to 28 hex chars", () => {
    expect(shortHash("abc")).toBe(shortHash("abc"));
    expect(shortHash("abc")).not.toBe(shortHash("abd"));
    expect(shortHash("x".repeat(5000))).toMatch(/^[0-9a-f]{28}$/);
  });
});
