import type { Bill, PortionCounter } from "@plateform/domain";
import type { HubEvent, HubItem, HubSnapshot } from "./types.js";

function upsert<T extends { id: string }>(list: T[], next: T): T[] {
  const i = list.findIndex((x) => x.id === next.id);
  if (i === -1) return [...list, next];
  const copy = list.slice();
  copy[i] = next;
  return copy;
}

/**
 * Applies confirmed hub events to the local cache. Only the touched entities
 * change identity, so React re-renders just what is affected (§2 lesson 3).
 * Events older than the snapshot are ignored; a gap means "reload snapshot".
 */
export function applyEvents(state: HubSnapshot, events: readonly HubEvent[]): { state: HubSnapshot; gap: boolean } {
  let s = state;
  for (const e of events) {
    if (e.seq <= s.seq) continue;
    if (e.seq !== s.seq + 1) return { state: s, gap: true };
    const p = e.payload;
    let bills = s.bills;
    let items = s.items;
    let counters = s.counters;
    if (p.bill) bills = upsert(bills, p.bill as Bill);
    if (p.item) items = upsert(items, p.item as HubItem);
    if (Array.isArray(p.items)) for (const it of p.items as HubItem[]) items = upsert(items, it);
    if (p.counter) {
      const c = p.counter as PortionCounter;
      const i = counters.findIndex((x) => x.productId === c.productId);
      counters = i === -1 ? [...counters, c] : counters.map((x, j) => (j === i ? c : x));
    }
    s = { ...s, bills, items, counters, seq: e.seq };
    // Day figures are aggregates: the cash desk reloads them with the snapshot.
  }
  return { state: s, gap: false };
}
