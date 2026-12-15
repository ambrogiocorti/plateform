import { hasRole, isAdmin, type Actor } from "./roles.js";
import { err, ok, type Result } from "./result.js";

/**
 * Lifecycle of a single ordered item.
 *
 *   HELD ──fire──▶ SENT ──start──▶ IN_PREPARATION ──ready──▶ READY ──serve──▶ SERVED
 *     │              │                    │                     │                │
 *     └──cancel──────┴──cancel(admin)─────┴──cancel(admin)──────┘          return
 *                                                                                ▼
 *                                                                            RETURNED
 *
 * HELD: belongs to a later course ("uscita") that the waiter has not fired yet.
 * A waiter may cancel on their own until the kitchen starts the item.
 */
export const ITEM_STATUSES = [
  "HELD",
  "SENT",
  "IN_PREPARATION",
  "READY",
  "SERVED",
  "CANCELLED",
  "RETURNED",
] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

export type ItemAction = "fire" | "start" | "ready" | "serve" | "cancel" | "return";

export interface OrderItem {
  readonly id: string;
  readonly billId: string;
  readonly productId: string;
  readonly quantity: number;
  readonly course: number;
  readonly status: ItemStatus;
  readonly version: number;
  readonly cancelReason?: string;
}

const KITCHEN_ROLES = ["KITCHEN", "KITCHEN_ADMIN", "PASS"] as const;

function forbidden(message: string): Result<never> {
  return err("FORBIDDEN", message);
}

function invalid(item: OrderItem, action: ItemAction): Result<never> {
  return err("INVALID_TRANSITION", `Azione «${action}» non possibile nello stato ${item.status}.`, {
    status: item.status,
    action,
  });
}

function move(item: OrderItem, status: ItemStatus, extra?: Partial<OrderItem>): Result<OrderItem> {
  return ok({ ...item, ...extra, status, version: item.version + 1 });
}

export interface TransitionOptions {
  /** Required for cancel and return. */
  readonly reason?: string;
}

export function transitionItem(
  item: OrderItem,
  action: ItemAction,
  actor: Actor,
  options: TransitionOptions = {},
): Result<OrderItem> {
  switch (action) {
    case "fire":
      if (item.status !== "HELD") return invalid(item, action);
      if (!isAdmin(actor) && !hasRole(actor, "WAITER")) {
        return forbidden("Solo il cameriere può far partire l'uscita.");
      }
      return move(item, "SENT");
    case "start":
      if (item.status !== "SENT") return invalid(item, action);
      if (!isAdmin(actor) && !hasRole(actor, ...KITCHEN_ROLES)) {
        return forbidden("Solo la cucina può iniziare la preparazione.");
      }
      return move(item, "IN_PREPARATION");
    case "ready":
      if (item.status !== "SENT" && item.status !== "IN_PREPARATION") return invalid(item, action);
      if (!isAdmin(actor) && !hasRole(actor, ...KITCHEN_ROLES)) {
        return forbidden("Solo la cucina può segnare un piatto come pronto.");
      }
      return move(item, "READY");
    case "serve":
      if (item.status !== "READY") return invalid(item, action);
      if (!isAdmin(actor) && !hasRole(actor, "WAITER", "RUNNER", "PASS")) {
        return forbidden("Solo sala o Pass possono segnare un piatto come servito.");
      }
      return move(item, "SERVED");
    case "cancel": {
      if (!options.reason?.trim()) {
        return err("INVALID_ARGUMENT", "Indica il motivo dell'annullo.");
      }
      if (item.status === "HELD" || item.status === "SENT") {
        if (!isAdmin(actor) && !hasRole(actor, "WAITER")) {
          return forbidden("Solo il cameriere o l'admin possono annullare.");
        }
        return move(item, "CANCELLED", { cancelReason: options.reason });
      }
      if (item.status === "IN_PREPARATION" || item.status === "READY" || item.status === "RETURNED") {
        if (!isAdmin(actor)) {
          return forbidden("La cucina ha già iniziato: serve l'admin di sede per annullare.");
        }
        return move(item, "CANCELLED", { cancelReason: options.reason });
      }
      return invalid(item, action);
    }
    case "return":
      if (item.status !== "SERVED") return invalid(item, action);
      if (!options.reason?.trim()) {
        return err("INVALID_ARGUMENT", "Indica il motivo del piatto tornato indietro.");
      }
      if (!isAdmin(actor) && !hasRole(actor, "WAITER", "KITCHEN_ADMIN")) {
        return forbidden("Non puoi registrare un piatto tornato indietro.");
      }
      return move(item, "RETURNED", { cancelReason: options.reason });
  }
}

/** Items that still count economically on the bill. */
export function isBillable(status: ItemStatus): boolean {
  return status !== "CANCELLED";
}

/** Items the kitchen must see on its screens. */
export function isVisibleToKitchen(status: ItemStatus): boolean {
  return status === "SENT" || status === "IN_PREPARATION" || status === "READY";
}
