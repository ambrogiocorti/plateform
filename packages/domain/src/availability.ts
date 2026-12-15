import { err, ok, type Result } from "./result.js";

/**
 * Counted portions per product and service shift. `remaining === null` means
 * the product is not counted. Reaching zero marks it sold out automatically
 * (acceptance test CORE-03: never negative).
 */
export interface PortionCounter {
  readonly productId: string;
  readonly remaining: number | null;
  readonly soldOut: boolean;
}

function assertQuantity(quantity: number): Result<void> {
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    return err("INVALID_ARGUMENT", "La quantità deve essere un intero positivo.", { quantity });
  }
  return ok(undefined);
}

export function reservePortions(counter: PortionCounter, quantity: number): Result<PortionCounter> {
  const q = assertQuantity(quantity);
  if (!q.ok) return q;
  if (counter.soldOut) {
    return err("SOLD_OUT", "Piatto esaurito.", { productId: counter.productId });
  }
  if (counter.remaining === null) return ok(counter);
  if (quantity > counter.remaining) {
    return err("INSUFFICIENT_PORTIONS", `Restano solo ${counter.remaining} porzioni.`, {
      productId: counter.productId,
      remaining: counter.remaining,
    });
  }
  const remaining = counter.remaining - quantity;
  return ok({ ...counter, remaining, soldOut: remaining === 0 });
}

/** Gives portions back (e.g. item cancelled before the kitchen started it). */
export function releasePortions(counter: PortionCounter, quantity: number): Result<PortionCounter> {
  const q = assertQuantity(quantity);
  if (!q.ok) return q;
  if (counter.remaining === null) return ok(counter);
  const remaining = counter.remaining + quantity;
  return ok({ ...counter, remaining, soldOut: false });
}

/** Manual stock reset by the admin or kitchen. `null` = not counted. */
export function setPortions(counter: PortionCounter, remaining: number | null): Result<PortionCounter> {
  if (remaining !== null && (!Number.isSafeInteger(remaining) || remaining < 0)) {
    return err("INVALID_ARGUMENT", "Numero di porzioni non valido.", { remaining });
  }
  return ok({ ...counter, remaining, soldOut: remaining === 0 });
}

/** Quick "esaurito" toggle from kitchen or admin. */
export function setSoldOut(counter: PortionCounter, soldOut: boolean): PortionCounter {
  return { ...counter, soldOut };
}
