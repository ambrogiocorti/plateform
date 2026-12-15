import type { Product } from "../order/types.js";

/** Lowercase, no accents, single spaces. */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Instant product search (prompt v2 §7.5: «lasa» → Lasagne).
 * Every typed word must be the start of a word in the name; results that match
 * at the start of the name come first, then alphabetical.
 */
export function searchProducts(products: readonly Product[], query: string): Product[] {
  const terms = normalize(query).split(" ").filter(Boolean);
  if (terms.length === 0) return [...products];
  const scored: Array<{ p: Product; score: number }> = [];
  for (const p of products) {
    const name = normalize(p.name);
    const words = name.split(/[\s'’-]+/);
    if (!terms.every((t) => words.some((w) => w.startsWith(t)))) continue;
    scored.push({ p, score: name.startsWith(terms[0] ?? "") ? 0 : 1 });
  }
  return scored
    .sort((a, b) => a.score - b.score || a.p.name.localeCompare(b.p.name, "it"))
    .map((s) => s.p);
}
