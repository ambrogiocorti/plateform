import { cents, formatEuro } from "@plateform/domain";
import { Button, cx } from "@plateform/ui";
import { useState } from "react";
import { useHub } from "../../hub/HubProvider.js";
import { parseEuro } from "../../lib/money.js";

export interface ClosedSummary {
  byMethod: { CASH: number; CARD: number; SATISPAY: number };
  total: number;
  tips: number;
  expectedCash: number;
  countedCash: number;
  difference: number;
  openingFloat: number;
  paymentsCount: number;
}

/** Evening close: counted cash vs expected; a difference needs the admin and a reason. */
export function DayClose({ onClosed }: { onClosed: (s: ClosedSummary) => void }) {
  const { snapshot, send } = useHub();
  const [counted, setCounted] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const day = snapshot?.day;
  if (!day) return null;
  const expected = day.openingFloat + day.byMethod.CASH + day.cashTips;
  const countedCents = parseEuro(counted);
  const diff = countedCents === null ? null : countedCents - expected;
  const row = (label: string, v: number, strong = false) => (
    <div className={cx("flex justify-between py-1.5", strong && "text-lg font-extrabold")}>
      <span>{label}</span>
      <span className="tabular-nums">{formatEuro(cents(v))}</span>
    </div>
  );

  return (
    <section className="mx-auto max-w-lg space-y-4 rounded-ticket border-2 border-border bg-surface p-5">
      <h2 className="text-xl font-extrabold">Chiusura serata</h2>
      <div className="divide-y divide-border">
        {row("Fondo iniziale", day.openingFloat)}
        {row("Contanti", day.byMethod.CASH)}
        {row("POS", day.byMethod.CARD)}
        {row("Satispay", day.byMethod.SATISPAY)}
        {day.tips > 0 && row("Mance", day.tips)}
        {row("Totale incassato", day.total, true)}
        {row("Contante atteso nel cassetto", expected, true)}
      </div>
      <p className="text-[13px] text-muted">{day.paymentsCount} pagamenti{day.voidedCount > 0 ? `, ${day.voidedCount} stornati` : ""}.</p>
      <label className="flex items-center justify-between gap-3">
        <span className="font-semibold">Contante contato</span>
        <input
          inputMode="decimal"
          value={counted}
          onChange={(e) => setCounted(e.target.value)}
          placeholder="0,00"
          aria-label="Contante contato"
          className="min-h-12 w-40 rounded-control border-2 border-border px-3 text-right text-lg font-bold tabular-nums"
        />
      </label>
      {diff !== null && (
        <p className={cx("text-lg font-extrabold", diff === 0 ? "text-success" : "text-danger")}>
          {diff === 0 ? "Il contante torna." : `Differenza: ${formatEuro(cents(diff))}`}
        </p>
      )}
      {diff !== null && diff !== 0 && (
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Motivo della differenza (serve l'admin)"
          aria-label="Motivo della differenza"
          className="min-h-12 w-full rounded-control border-2 border-border px-3"
        />
      )}
      {error && <p role="alert" className="font-semibold text-danger">{error}</p>}
      <Button
        size="L"
        block
        disabled={countedCents === null}
        onClick={async () => {
          const r = await send("day.close", { dayId: day.id, countedCash: countedCents ?? 0, ...(reason.trim() ? { reason } : {}) });
          if (!r.ok) return setError(r.error.message);
          const summary = (r.events[0]?.payload.day as { summary: ClosedSummary } | undefined)?.summary;
          if (summary) onClosed(summary);
        }}
      >
        Chiudi la serata
      </Button>
    </section>
  );
}

export function DayCloseSummary({ s, onDone }: { s: ClosedSummary; onDone: () => void }) {
  return (
    <section className="mx-auto max-w-lg space-y-2 rounded-ticket border-2 border-success bg-surface p-5">
      <h2 className="text-xl font-extrabold text-success">Serata chiusa</h2>
      <p>Totale incassato: <strong className="tabular-nums">{formatEuro(cents(s.total))}</strong> in {s.paymentsCount} pagamenti.</p>
      <p>Contanti {formatEuro(cents(s.byMethod.CASH))} · POS {formatEuro(cents(s.byMethod.CARD))} · Satispay {formatEuro(cents(s.byMethod.SATISPAY))}</p>
      <p>Contante contato {formatEuro(cents(s.countedCash))} (atteso {formatEuro(cents(s.expectedCash))}, differenza {formatEuro(cents(s.difference))}).</p>
      <p className="text-[13px] text-muted">Il riepilogo è salvato sull'hub e non si può modificare. Il PDF arriva con i report.</p>
      <Button variant="secondary" onClick={onDone}>Nuova giornata</Button>
    </section>
  );
}
