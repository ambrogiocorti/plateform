import {
  amountForLines,
  billTotals,
  formatEuro,
  min,
  multiply,
  paidQuantities,
  splitEven,
  ZERO,
  type Cents,
  type LineAllocation,
  type PaymentMethod,
} from "@plateform/domain";
import { Button, Chip, QuantityStepper, cx } from "@plateform/ui";
import { useMemo, useState } from "react";
import { useHub } from "../../hub/HubProvider.js";
import { uuid } from "../../hub/ids.js";
import { go } from "../../lib/route.js";
import { parseEuro } from "../../lib/money.js";
import { PaymentPanel } from "./PaymentPanel.js";

type Mode = "all" | "items" | "split" | "amount";

/** Free payment of a bill (§7.7): all, selected dishes, alla romana, any amount; several passes. */
export function BillPay({ billId }: { billId: string }) {
  const { snapshot, send } = useHub();
  const [mode, setMode] = useState<Mode>("all");
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [parts, setParts] = useState(2);
  // Alla romana: shares are computed once from the amount due when the split starts.
  const [split, setSplit] = useState<{ base: Cents; paid: number } | null>(null);
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bill = snapshot?.bills.find((b) => b.id === billId);
  const paidQty = useMemo(() => (bill ? paidQuantities(bill) : new Map<string, number>()), [bill]);
  if (!bill || !snapshot?.config) return <p className="text-muted">Conto non trovato.</p>;
  const totals = billTotals(bill);
  const table = snapshot.config.tables.find((t) => t.id === bill.tableId);
  const allocations: LineAllocation[] = Object.entries(selected)
    .filter(([, q]) => q > 0)
    .map(([lineId, quantity]) => ({ lineId, quantity }));
  const itemsAmount = allocations.length > 0 ? amountForLines(bill, allocations) : null;
  const amount: Cents =
    mode === "all"
      ? totals.due
      : mode === "items"
        ? itemsAmount?.ok
          ? itemsAmount.value
          : ZERO
        : mode === "split"
          ? min(splitEven(split?.base ?? totals.due, parts)[split?.paid ?? 0] ?? totals.due, totals.due)
          : (parseEuro(custom) ?? ZERO);

  async function pay(method: PaymentMethod) {
    setBusy(true);
    const r = await send(
      "payment.register",
      { billId, paymentId: uuid(), method, amount, tip: 0, allocations: mode === "items" ? allocations : [] },
      bill?.version,
    );
    setBusy(false);
    if (!r.ok) return setError(r.error.message);
    setError(null);
    if (mode === "split") setSplit((cur) => ({ base: cur?.base ?? totals.due, paid: (cur?.paid ?? 0) + 1 }));
    setSelected({});
    setCustom("");
  }

  async function close() {
    const r = await send("bill.close", { billId });
    if (!r.ok) return setError(r.error.message);
    go("cassa/conti");
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-3 lg:grid-cols-[1fr_380px]">
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-extrabold">{table?.label ?? "Banco"} · {bill.name}</h2>
          <Button variant="ghost" onClick={() => go("cassa/conti")}>Torna ai conti</Button>
        </div>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Come paga">
          <Chip selected={mode === "all"} onClick={() => setMode("all")}>Tutto</Chip>
          <Chip selected={mode === "items"} onClick={() => setMode("items")}>Per piatti</Chip>
          <Chip
            selected={mode === "split"}
            onClick={() => {
              setMode("split");
              setSplit({ base: totals.due, paid: 0 });
            }}
          >
            Alla romana
          </Chip>
          <Chip selected={mode === "amount"} onClick={() => setMode("amount")}>Importo libero</Chip>
        </div>
        {mode === "split" && (
          <div className="flex items-center gap-3">
            <span className="font-semibold">Quote</span>
            <QuantityStepper
              value={parts}
              onChange={(n) => {
                setParts(n);
                setSplit({ base: totals.due, paid: 0 });
              }}
              min={2}
              max={30}
              label="Quote"
            />
            <span className="font-semibold">
              Quota {Math.min((split?.paid ?? 0) + 1, parts)} di {parts}: {formatEuro(amount)}
            </span>
          </div>
        )}
        {mode === "amount" && (
          <input
            inputMode="decimal"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder="Importo, es. 20,00"
            aria-label="Importo libero"
            className="min-h-12 w-48 rounded-control border-2 border-border bg-surface px-3 text-right text-lg font-bold tabular-nums"
          />
        )}
        <ul className="divide-y divide-border rounded-ticket border-2 border-border bg-surface">
          {bill.lines.map((l) => {
            const paid = paidQty.get(l.id) ?? 0;
            const left = l.quantity - paid;
            const disabled = l.voided || l.complimentary || left <= 0;
            return (
              <li key={l.id} className={cx("flex min-h-14 items-center gap-3 px-3 py-2", disabled && "opacity-50")}>
                <span className="min-w-0 flex-1">
                  <span className={cx("block font-semibold", l.voided && "line-through")}>{l.quantity}× {l.description}</span>
                  <span className="text-[13px] text-muted">
                    {l.voided ? "Annullato" : l.complimentary ? "Omaggio" : paid > 0 ? `Pagati ${paid} di ${l.quantity}` : ""}
                  </span>
                </span>
                {mode === "items" && !disabled && (
                  <QuantityStepper value={selected[l.id] ?? 0} onChange={(q) => setSelected({ ...selected, [l.id]: q })} min={0} max={left} label={l.description} />
                )}
                <span className="w-20 text-right font-bold tabular-nums">{formatEuro(multiply(l.unitPrice, l.quantity))}</span>
              </li>
            );
          })}
        </ul>
        {error && <p role="alert" className="rounded-control bg-danger/10 p-2 font-semibold text-danger">{error}</p>}
      </section>
      <aside className="space-y-3">
        {totals.due > 0 ? (
          <PaymentPanel
            title="Pagamento"
            amount={amount}
            lines={[
              { label: "Totale conto", value: totals.total },
              ...(totals.discount > 0 ? [{ label: "Sconti", value: totals.discount }] : []),
              { label: "Già pagato", value: totals.paid },
              { label: "Resta", value: totals.due },
            ]}
            cardEnabled={snapshot.config.enabledModules.includes("CARD_AND_SATISPAY")}
            busy={busy}
            actionLabel="Incassa"
            onPay={(m) => void pay(m)}
          />
        ) : (
          <section className="space-y-3 rounded-ticket bg-nav p-4 text-on-nav">
            <p className="text-lg font-bold">Conto saldato: {formatEuro(totals.paid)}</p>
            <Button size="XL" block onClick={() => void close()}>Chiudi conto e libera</Button>
          </section>
        )}
      </aside>
    </div>
  );
}
