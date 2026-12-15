/**
 * Money is always an integer number of euro cents. Never use floats for
 * amounts. Rounding rule (documented in docs/DOMAIN.md): percentages are
 * expressed in basis points (1% = 100) and rounded half away from zero to the
 * nearest cent.
 */
declare const centsBrand: unique symbol;
export type Cents = number & { readonly [centsBrand]: true };

export function cents(value: number): Cents {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`Importo non valido (centesimi interi richiesti): ${value}`);
  }
  return value as Cents;
}

export const ZERO = cents(0);

export function add(a: Cents, b: Cents): Cents {
  return cents(a + b);
}

export function subtract(a: Cents, b: Cents): Cents {
  return cents(a - b);
}

export function sum(values: readonly Cents[]): Cents {
  let total = 0;
  for (const v of values) total += v;
  return cents(total);
}

export function multiply(amount: Cents, quantity: number): Cents {
  if (!Number.isSafeInteger(quantity)) {
    throw new RangeError(`Quantità non valida: ${quantity}`);
  }
  return cents(amount * quantity);
}

export function min(a: Cents, b: Cents): Cents {
  return a <= b ? a : b;
}

/** Integer division rounding half away from zero. `divisor` must be > 0. */
function divRound(numerator: number, divisor: number): number {
  const sign = numerator < 0 ? -1 : 1;
  const abs = Math.abs(numerator);
  let q = Math.floor(abs / divisor);
  const r = abs - q * divisor;
  if (r * 2 >= divisor) q += 1;
  return sign * q;
}

/** `basisPoints` = percentage × 100 (e.g. 10% → 1000). */
export function percentOf(amount: Cents, basisPoints: number): Cents {
  if (!Number.isSafeInteger(basisPoints) || basisPoints < 0 || basisPoints > 10_000) {
    throw new RangeError(`Percentuale non valida: ${basisPoints}`);
  }
  return cents(divRound(amount * basisPoints, 10_000));
}

/**
 * Splits `total` into `parts` shares that differ by at most one cent and sum
 * exactly to `total` ("alla romana"). Extra cents go to the first shares.
 */
export function splitEven(total: Cents, parts: number): Cents[] {
  if (!Number.isSafeInteger(parts) || parts < 1) {
    throw new RangeError(`Numero di quote non valido: ${parts}`);
  }
  if (total < 0) throw new RangeError("Impossibile dividere un importo negativo");
  const base = Math.floor(total / parts);
  const remainder = total - base * parts;
  return Array.from({ length: parts }, (_, i) => cents(base + (i < remainder ? 1 : 0)));
}

/**
 * Allocates `total` proportionally to non-negative integer `weights`
 * (largest-remainder method). The result always sums exactly to `total`.
 */
export function allocate(total: Cents, weights: readonly number[]): Cents[] {
  if (total < 0) throw new RangeError("Impossibile ripartire un importo negativo");
  if (weights.length === 0) throw new RangeError("Nessun peso indicato");
  for (const w of weights) {
    if (!Number.isSafeInteger(w) || w < 0) throw new RangeError(`Peso non valido: ${w}`);
  }
  const weightSum = weights.reduce((a, b) => a + b, 0);
  if (weightSum === 0) return splitEven(total, weights.length);
  if (!Number.isSafeInteger(total * weightSum)) throw new RangeError("Importi troppo grandi");
  const shares = weights.map((w) => Math.floor((total * w) / weightSum));
  const remainders = weights.map((w, i) => ({ i, r: total * w - (shares[i] ?? 0) * weightSum }));
  let left = total - shares.reduce((a, b) => a + b, 0);
  remainders.sort((a, b) => b.r - a.r || a.i - b.i);
  for (const { i } of remainders) {
    if (left === 0) break;
    shares[i] = (shares[i] ?? 0) + 1;
    left -= 1;
  }
  return shares.map((s) => cents(s));
}

const euroFormatter = new Intl.NumberFormat("it-IT", {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 2,
  useGrouping: "always",
});

export function formatEuro(amount: Cents): string {
  return euroFormatter.format(amount / 100);
}

/** Change to give back for a cash payment, or an error if not enough was received. */
export function cashChange(received: Cents, amount: Cents): Cents | null {
  return received >= amount ? cents(received - amount) : null;
}
