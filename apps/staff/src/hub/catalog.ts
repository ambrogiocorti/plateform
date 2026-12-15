import type { ConfigSnapshot } from "@plateform/contracts";
import { cents, type PortionCounter } from "@plateform/domain";
import type { Catalog } from "../order/types.js";

/** Builds the waiter catalogue from the hub configuration and live portion counters. */
export function toCatalog(config: ConfigSnapshot, counters: readonly PortionCounter[]): Catalog {
  const byProduct = new Map(counters.map((c) => [c.productId, c]));
  return {
    categories: config.categories,
    products: config.products.map((p) => {
      const c = byProduct.get(p.id);
      return {
        id: p.id,
        name: p.name,
        categoryId: p.categoryId,
        price: cents(p.price),
        allergens: p.allergens,
        variantGroups: p.variantGroups.map((g) => ({ ...g, options: g.options.map((o) => ({ ...o, surcharge: cents(o.surcharge) })) })),
        removable: p.removable,
        remaining: c ? c.remaining : p.portions,
        soldOut: c ? c.soldOut : p.portions === 0,
        course: p.course,
      };
    }),
  };
}
