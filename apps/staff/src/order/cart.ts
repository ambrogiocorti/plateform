import { cents, multiply, sum, type Cents } from "@plateform/domain";
import { uuid } from "../hub/ids.js";
import type { Product } from "./types.js";

export interface CartLine {
  key: string;
  /** Stable id of the order item this line becomes on the hub. */
  itemId: string;
  productId: string;
  name: string;
  quantity: number;
  course: number;
  unitPrice: Cents;
  variantIds: string[];
  variantNames: string[];
  removed: string[];
  note: string;
}

export interface Cart {
  lines: CartLine[];
}

export const emptyCart: Cart = { lines: [] };

export interface Customisation {
  variantIds: string[];
  removed: string[];
  note: string;
}

const plain: Customisation = { variantIds: [], removed: [], note: "" };

export function lineKey(productId: string, course: number, c: Customisation): string {
  return [productId, course, [...c.variantIds].sort().join("+"), [...c.removed].sort().join("+"), c.note.trim()].join("|");
}

export function unitPriceFor(product: Product, variantIds: readonly string[]): Cents {
  const surcharges = product.variantGroups
    .flatMap((g) => g.options)
    .filter((o) => variantIds.includes(o.id))
    .map((o) => o.surcharge);
  return cents(product.price + sum(surcharges));
}

/** Validates a choice of variants against the product's groups. Returns an Italian message or null. */
export function variantError(product: Product, variantIds: readonly string[]): string | null {
  for (const g of product.variantGroups) {
    const chosen = g.options.filter((o) => variantIds.includes(o.id)).length;
    if (chosen < g.min) return `Scegli ${g.min === 1 ? "un'opzione" : `almeno ${g.min} opzioni`} in «${g.name}».`;
    if (chosen > g.max) return `Massimo ${g.max} in «${g.name}».`;
  }
  return null;
}

/** Products that can be added with one tap (no mandatory choice). */
export function isOneTap(product: Product): boolean {
  return product.variantGroups.every((g) => g.min === 0);
}

/**
 * Adds one unit. Same product + course + customisation increments the existing
 * line, so tapping "+" repeatedly is just a quantity change.
 */
export function addToCart(cart: Cart, product: Product, course: number, c: Customisation = plain, quantity = 1): Cart {
  const key = lineKey(product.id, course, c);
  const existing = cart.lines.find((l) => l.key === key);
  if (existing) {
    return { lines: cart.lines.map((l) => (l.key === key ? { ...l, quantity: l.quantity + quantity } : l)) };
  }
  const variantNames = product.variantGroups.flatMap((g) => g.options).filter((o) => c.variantIds.includes(o.id)).map((o) => o.name);
  return {
    lines: [
      ...cart.lines,
      {
        key,
        itemId: uuid(),
        productId: product.id,
        name: product.name,
        quantity,
        course,
        unitPrice: unitPriceFor(product, c.variantIds),
        variantIds: [...c.variantIds],
        variantNames,
        removed: [...c.removed],
        note: c.note.trim(),
      },
    ],
  };
}

export function setQuantity(cart: Cart, key: string, quantity: number): Cart {
  if (quantity <= 0) return { lines: cart.lines.filter((l) => l.key !== key) };
  return { lines: cart.lines.map((l) => (l.key === key ? { ...l, quantity } : l)) };
}

export function moveToCourse(cart: Cart, key: string, course: number): Cart {
  const line = cart.lines.find((l) => l.key === key);
  if (!line || line.course === course) return cart;
  const without = cart.lines.filter((l) => l.key !== key);
  const newKey = lineKey(line.productId, course, { variantIds: line.variantIds, removed: line.removed, note: line.note });
  const target = without.find((l) => l.key === newKey);
  if (target) {
    return { lines: without.map((l) => (l.key === newKey ? { ...l, quantity: l.quantity + line.quantity } : l)) };
  }
  return { lines: [...without, { ...line, course, key: newKey }] };
}

export function quantityOf(cart: Cart, productId: string): number {
  return cart.lines.filter((l) => l.productId === productId).reduce((n, l) => n + l.quantity, 0);
}

export function cartTotal(cart: Cart): Cents {
  return sum(cart.lines.map((l) => multiply(l.unitPrice, l.quantity)));
}

export function cartCount(cart: Cart): number {
  return cart.lines.reduce((n, l) => n + l.quantity, 0);
}

/** Lines grouped by course, in course order. */
export function byCourse(cart: Cart): Array<{ course: number; lines: CartLine[] }> {
  const courses = [...new Set(cart.lines.map((l) => l.course))].sort((a, b) => a - b);
  return courses.map((course) => ({ course, lines: cart.lines.filter((l) => l.course === course) }));
}
