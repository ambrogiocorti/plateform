import { cents, sum, ZERO, type Cents } from "./money.js";
import type { PaymentMethod } from "./bill.js";
import { canTakePayments, isAdmin, type Actor } from "./roles.js";
import { err, ok, type Result } from "./result.js";

/**
 * End-of-evening cash close ("chiusura serata", prompt v2 §7.7): opening
 * float, takings per method, counted cash and difference from expected.
 * A non-zero difference needs an admin, with a reason. The result is an
 * immutable snapshot.
 */
export interface LoggedPayment {
  readonly paymentId: string;
  readonly method: PaymentMethod;
  readonly amount: Cents;
  readonly tip: Cents;
  readonly voided: boolean;
  readonly operatorId: string;
}

export interface DayCloseInput {
  readonly openingFloat: Cents;
  readonly countedCash: Cents;
  readonly reason?: string;
}

export interface DayCloseSummary {
  readonly byMethod: Readonly<Record<PaymentMethod, Cents>>;
  readonly tips: Cents;
  readonly total: Cents;
  readonly paymentsCount: number;
  readonly voidedCount: number;
  readonly openingFloat: Cents;
  readonly expectedCash: Cents;
  readonly countedCash: Cents;
  readonly difference: Cents;
  readonly byOperator: Readonly<Record<string, Cents>>;
  readonly reason: string | null;
  readonly approvedBy: string | null;
}

export function summarisePayments(payments: readonly LoggedPayment[]) {
  const live = payments.filter((p) => !p.voided);
  const byMethod: Record<PaymentMethod, Cents> = { CASH: ZERO, CARD: ZERO, SATISPAY: ZERO };
  const byOperator: Record<string, Cents> = {};
  for (const p of live) {
    byMethod[p.method] = cents(byMethod[p.method] + p.amount);
    byOperator[p.operatorId] = cents((byOperator[p.operatorId] ?? 0) + p.amount);
  }
  // Cash tips stay in the drawer: they are expected in the count.
  const cashTips = sum(live.filter((p) => p.method === "CASH").map((p) => p.tip));
  return {
    byMethod,
    byOperator,
    tips: sum(live.map((p) => p.tip)),
    cashTips,
    total: sum(live.map((p) => p.amount)),
    paymentsCount: live.length,
    voidedCount: payments.length - live.length,
  };
}

export function closeDay(payments: readonly LoggedPayment[], input: DayCloseInput, actor: Actor): Result<DayCloseSummary> {
  if (!canTakePayments(actor)) return err("FORBIDDEN", "Solo cassa o admin possono chiudere la serata.");
  if (input.openingFloat < 0 || input.countedCash < 0) return err("INVALID_ARGUMENT", "Importi non validi.");
  const s = summarisePayments(payments);
  const expectedCash = cents(input.openingFloat + s.byMethod.CASH + s.cashTips);
  const difference = cents(input.countedCash - expectedCash);
  let approvedBy: string | null = null;
  if (difference !== 0) {
    if (!isAdmin(actor)) {
      return err("FORBIDDEN", "Il contante non torna: serve l'admin di sede per chiudere con una differenza.", {
        difference,
      });
    }
    if (!input.reason?.trim()) return err("INVALID_ARGUMENT", "Indica il motivo della differenza di cassa.");
    approvedBy = actor.userId;
  }
  return ok({
    byMethod: s.byMethod,
    tips: s.tips,
    total: s.total,
    paymentsCount: s.paymentsCount,
    voidedCount: s.voidedCount,
    openingFloat: input.openingFloat,
    expectedCash,
    countedCash: input.countedCash,
    difference,
    byOperator: s.byOperator,
    reason: input.reason?.trim() || null,
    approvedBy,
  });
}
