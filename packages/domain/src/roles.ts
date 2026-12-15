export const ROLES = [
  "SUPER_ADMIN",
  "ADMIN",
  "KITCHEN_ADMIN",
  "KITCHEN",
  "PASS",
  "WAITER",
  "RUNNER",
  "HOST",
  "CASHIER",
] as const;

export type Role = (typeof ROLES)[number];

/** Who is issuing a command. Built by the hub from the verified session. */
export interface Actor {
  readonly userId: string;
  readonly roles: readonly Role[];
}

export function hasRole(actor: Actor, ...roles: Role[]): boolean {
  return actor.roles.some((r) => roles.includes(r));
}

export function isAdmin(actor: Actor): boolean {
  return hasRole(actor, "ADMIN", "SUPER_ADMIN");
}

export interface TableAssignment {
  readonly tableId: string;
  readonly assignedWaiterIds: readonly string[];
}

/**
 * Everybody sees every table; only the assigned waiters (and admins) may
 * change orders on it (acceptance test CORE-04).
 */
export function canManageTable(actor: Actor, table: TableAssignment): boolean {
  if (isAdmin(actor)) return true;
  return hasRole(actor, "WAITER") && table.assignedWaiterIds.includes(actor.userId);
}

export function canTakePayments(actor: Actor): boolean {
  return isAdmin(actor) || hasRole(actor, "CASHIER");
}
