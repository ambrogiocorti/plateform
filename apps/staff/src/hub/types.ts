import type { ConfigSnapshot } from "@plateform/contracts";
import type { Bill, OrderItem, PortionCounter } from "@plateform/domain";

/** Mirrors apps/hub StoredItem. */
export interface HubItem extends OrderItem {
  name: string;
  variantNames: string[];
  removed: string[];
  note: string;
  unitPrice: number;
  sentAt: string | null;
}

export interface DayStatus {
  id: string;
  openingFloat: number;
  byMethod: { CASH: number; CARD: number; SATISPAY: number };
  byOperator: Record<string, number>;
  tips: number;
  cashTips: number;
  total: number;
  paymentsCount: number;
  voidedCount: number;
}

export interface HubSnapshot {
  day: DayStatus | null;
  config: ConfigSnapshot | null;
  bills: Bill[];
  items: HubItem[];
  counters: PortionCounter[];
  seq: number;
  generation: number;
  /** Eventi non ancora inviati al cloud. */
  pendingSync: number;
}

export interface HubEvent {
  seq: number;
  type: string;
  payload: Record<string, unknown>;
}

export type CommandOutcome =
  | { ok: true; duplicate: boolean; events: HubEvent[] }
  | { ok: false; error: { code: string; message: string } };
