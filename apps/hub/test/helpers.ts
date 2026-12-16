import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { ConfigSnapshot } from "@plateform/contracts";
import type { Actor } from "@plateform/domain";
import { openDb } from "../src/db.js";
import { Engine } from "../src/engine.js";

export const snapshot = JSON.parse(readFileSync(new URL("../fixtures/demo-snapshot.json", import.meta.url), "utf8")) as ConfigSnapshot;

const byName = (name: string) => {
  const u = snapshot.users.find((x) => x.name.startsWith(name));
  if (!u) throw new Error(name);
  return { userId: u.id, roles: u.roles } satisfies Actor;
};
export const admin = byName("Ambrogio");
export const giulia = byName("Giulia");
export const marco = byName("Marco");
export const kitchen = byName("Cucina");
export const cassa1 = byName("Cassa 1");
export const cassa2 = byName("Cassa 2");

export const product = (name: string) => {
  const p = snapshot.products.find((x) => x.name.startsWith(name));
  if (!p) throw new Error(name);
  return p;
};
export const table = (n: number) => {
  const t = snapshot.tables[n - 1];
  if (!t) throw new Error(String(n));
  return t;
};

export function newEngine(path = ":memory:") {
  const engine = new Engine(openDb(path));
  const r = engine.applyConfig(snapshot);
  if (!r.ok) throw new Error(r.error.message);
  return engine;
}

let counter = 0;
export function cmd<T extends string>(type: T, payload: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  counter += 1;
  return {
    commandId: randomUUID(),
    idempotencyKey: `test-device:${counter}:${randomUUID()}`,
    deviceId: "0b7e7c0a-4a8f-4b0e-8f5a-2c1d3e4f5a6b",
    issuedAt: new Date().toISOString(),
    type,
    payload,
    ...extra,
  };
}

export const line = (productName: string, quantity = 1, extra: Record<string, unknown> = {}) => {
  const p = product(productName);
  return { itemId: randomUUID(), productId: p.id, quantity, course: p.course, ...extra };
};

export function openBill(engine: Engine, actor: Actor, tableNo: number | null, name = "Conto") {
  const billId = randomUUID();
  const r = engine.execute(cmd("bill.open", { billId, tableId: tableNo === null ? null : table(tableNo).id, name, covers: 4 }), actor);
  if (!r.ok) throw new Error(r.error.message);
  return billId;
}

export function openDay(engine: Engine, actor: Actor, openingFloat = 10000) {
  const dayId = randomUUID();
  const r = engine.execute(cmd("day.open", { dayId, openingFloat }), actor);
  if (!r.ok) throw new Error(r.error.message);
  return dayId;
}
