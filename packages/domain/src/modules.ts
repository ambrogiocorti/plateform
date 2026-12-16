import { err, ok, type Result } from "./result.js";

export const MODULES = [
  "COURSES",
  "PASS",
  "QR_ORDERING",
  "QR_BILL_REQUEST",
  "RESERVATIONS",
  "TAKEAWAY",
  "COUNTER_PICKUP",
  "TABLE_SERVICE",
  "TIPS",
  "CARD_AND_SATISPAY",
  "INVENTORY",
  "RECIPES",
  "HACCP",
  "SHIFTS",
  "TIME_CLOCK",
  "REVIEWS",
  "PRINT_KITCHEN_TICKET",
  "PRINT_PRE_BILL",
  "PRINT_RECEIPT",
  "PRINT_PICKUP_NUMBER",
  "PRINT_DAY_CLOSE",
] as const;

export type ModuleKey = (typeof MODULES)[number];

/** Defaults for the "oratorio/evento" profile (prompt v2 §5.3). */
export const EVENT_PROFILE_DEFAULTS: ReadonlySet<ModuleKey> = new Set<ModuleKey>([
  "COURSES",
  "COUNTER_PICKUP",
  "TABLE_SERVICE",
  "CARD_AND_SATISPAY",
  "PRINT_KITCHEN_TICKET",
  "PRINT_PRE_BILL",
  "PRINT_RECEIPT",
  "PRINT_PICKUP_NUMBER",
  "PRINT_DAY_CLOSE",
]);

export interface ModuleState {
  /** Modules the venue admin switched on (no license: every module is available). */
  readonly enabled: ReadonlySet<ModuleKey>;
}

export type ModuleStatus = "DISABLED" | "ACTIVE";

export function moduleStatus(state: ModuleState, key: ModuleKey): ModuleStatus {
  return state.enabled.has(key) ? "ACTIVE" : "DISABLED";
}

/** Guard used by every command handler of an optional module (CFG-01). */
export function requireModule(state: ModuleState, key: ModuleKey): Result<void> {
  if (moduleStatus(state, key) === "ACTIVE") return ok(undefined);
  return err("MODULE_DISABLED", "Questa funzione è disattivata per la sede.", { module: key, status: "DISABLED" });
}

export function setModuleEnabled(state: ModuleState, key: ModuleKey, enabled: boolean): Result<ModuleState> {
  const next = new Set(state.enabled);
  if (enabled) next.add(key);
  else next.delete(key);
  return ok({ enabled: next });
}
