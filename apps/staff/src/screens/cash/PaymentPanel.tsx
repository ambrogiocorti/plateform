import { cashChange, cents, formatEuro, type Cents, type PaymentMethod } from "@plateform/domain";
import { Button, cx } from "@plateform/ui";
import { Banknote, CreditCard, Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import { parseEuro, quickCash } from "../../lib/money.js";

const METHODS: Array<{ id: PaymentMethod; label: string; icon: typeof Banknote }> = [
  { id: "CASH", label: "Contanti", icon: Banknote },
  { id: "CARD", label: "POS", icon: CreditCard },
  { id: "SATISPAY", label: "Satispay", icon: Smartphone },
];

export interface PaymentPanelProps {
  title: string;
  amount: Cents;
  lines?: Array<{ label: string; value: Cents }>;
  cardEnabled: boolean;
  busy: boolean;
  actionLabel: string;
  onPay: (method: PaymentMethod) => void;
}

/**
 * Navy totals panel of the cash desk (§6.3): amount due, method, cash received
 * with quick notes and change. Card and Satispay are confirmed manually by
 * the operator (no terminal integration).
 */
export function PaymentPanel({ title, amount, lines = [], cardEnabled, busy, actionLabel, onPay }: PaymentPanelProps) {
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [received, setReceived] = useState("");
  useEffect(() => setReceived(""), [amount]);
  const receivedCents = parseEuro(received);
  const change = method === "CASH" && receivedCents !== null ? cashChange(receivedCents, amount) : null;
  const notEnough = method === "CASH" && receivedCents !== null && change === null;

  return (
    <section className="flex flex-col gap-3 rounded-ticket bg-nav p-4 text-on-nav">
      <h2 className="text-[13px] font-extrabold tracking-wide text-on-nav/70 uppercase">{title}</h2>
      {lines.map((l) => (
        <div key={l.label} className="flex justify-between text-[15px] text-on-nav/80">
          <span>{l.label}</span>
          <span className="tabular-nums">{formatEuro(l.value)}</span>
        </div>
      ))}
      <div className="flex items-baseline justify-between">
        <span className="text-lg font-bold">Da pagare</span>
        <span className="text-[34px] font-extrabold tabular-nums">{formatEuro(amount)}</span>
      </div>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Metodo di pagamento">
        {METHODS.filter((m) => cardEnabled || m.id === "CASH").map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={method === m.id}
            onClick={() => setMethod(m.id)}
            className={cx(
              "flex min-h-14 flex-col items-center justify-center gap-1 rounded-control border-2 text-[15px] font-bold",
              method === m.id ? "border-white bg-white text-nav" : "border-nav-2 bg-nav-2 text-on-nav",
            )}
          >
            <m.icon size={20} aria-hidden />
            {m.label}
          </button>
        ))}
      </div>
      {method === "CASH" ? (
        <>
          <label className="flex items-center justify-between gap-2">
            <span className="font-semibold">Ricevuti</span>
            <input
              inputMode="decimal"
              value={received}
              onChange={(e) => setReceived(e.target.value)}
              placeholder="0,00"
              aria-label="Contanti ricevuti"
              className="min-h-12 w-36 rounded-control border-2 border-nav-2 bg-white px-3 text-right text-lg font-bold text-nav tabular-nums"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {quickCash(amount).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setReceived((v / 100).toFixed(2).replace(".", ","))}
                className="min-h-11 rounded-control bg-nav-2 px-3 font-bold tabular-nums"
              >
                {v === amount ? "Importo esatto" : formatEuro(v)}
              </button>
            ))}
          </div>
          <div className="flex items-baseline justify-between">
            <span className="font-semibold">Resto</span>
            <span className={cx("text-2xl font-extrabold tabular-nums", notEnough && "text-[#FF8A80]")}>
              {notEnough ? "Non basta" : formatEuro(change ?? cents(0))}
            </span>
          </div>
        </>
      ) : (
        <p className="text-[13px] text-on-nav/75">Conferma solo dopo l'esito positivo sul terminale: resta registrato a tuo nome.</p>
      )}
      <Button size="XL" block disabled={busy || amount <= 0 || notEnough} onClick={() => onPay(method)}>
        {actionLabel}
      </Button>
    </section>
  );
}
