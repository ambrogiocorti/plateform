import { cents, type Cents } from "@plateform/domain";

/** Parses "12", "12,5", "12,50", "12.50", "€ 1.234,56" into cents; null if invalid. */
export function parseEuro(text: string): Cents | null {
  const t = text.replace(/[€\s]/g, "");
  if (!t) return null;
  let normalised = t;
  if (t.includes(",")) normalised = t.replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalised)) return null;
  const [int, dec = ""] = normalised.split(".");
  return cents(Number(int) * 100 + Number(dec.padEnd(2, "0")));
}

/** Quick cash amounts: exact, then the next round notes above the amount. */
export function quickCash(amount: Cents): Cents[] {
  const notes = [500, 1000, 2000, 5000, 10000];
  const out = new Set<number>([amount]);
  for (const n of notes) {
    const v = Math.ceil(amount / n) * n;
    if (v > amount) out.add(v);
    if (out.size >= 4) break;
  }
  return [...out].map((v) => cents(v));
}
