import { billTotals, formatEuro } from "@plateform/domain";
import { Button, QuantityStepper, StatusBadge } from "@plateform/ui";
import { useState } from "react";
import { useHub } from "../hub/HubProvider.js";
import { uuid } from "../hub/ids.js";
import { go } from "../lib/route.js";
import { Shell } from "./Shell.js";

const STATUS: Record<string, { label: string; tone: "info" | "warning" | "success" | "neutral" }> = {
  OPEN: { label: "Aperto", tone: "info" },
  BILL_REQUESTED: { label: "Conto richiesto", tone: "warning" },
  PARTIALLY_PAID: { label: "Pagato in parte", tone: "warning" },
  PAID: { label: "Pagato", tone: "success" },
  CLOSED: { label: "Chiuso", tone: "neutral" },
};

/** Bills of one table; opening a new bill takes two taps. */
export function TableScreen({ tableId }: { tableId: string }) {
  const { snapshot, user, send } = useHub();
  const [name, setName] = useState("");
  const [covers, setCovers] = useState(2);
  const [error, setError] = useState<string | null>(null);
  const table = snapshot?.config?.tables.find((t) => t.id === tableId);
  if (!snapshot || !table) return <Shell title="Tavolo" onBack={() => go("tavoli")}>Caricamento…</Shell>;
  const mine = table.assignedWaiterIds.includes(user.id) || user.roles.includes("ADMIN");
  const bills = snapshot.bills.filter((b) => b.tableId === tableId && b.status !== "CLOSED");

  async function openBill() {
    const billId = uuid();
    const outcome = await send("bill.open", { billId, tableId, name: name.trim() || `Conto ${bills.length + 1}`, covers });
    if (!outcome.ok) return setError(outcome.error.message);
    go(`conto/${billId}`);
  }

  return (
    <Shell title={table.label} subtitle={mine ? "Tavolo tuo" : "Solo lettura: non è assegnato a te"} onBack={() => go("tavoli")}>
      <ul className="space-y-2">
        {bills.map((b) => {
          const t = billTotals(b);
          const st = STATUS[b.status] ?? { label: b.status, tone: "neutral" as const };
          return (
            <li key={b.id}>
              <button
                type="button"
                onClick={() => go(`conto/${b.id}`)}
                className="flex min-h-16 w-full items-center justify-between gap-2 rounded-control border-2 border-border bg-surface p-3 text-left"
              >
                <span>
                  <span className="block font-bold">{b.name}</span>
                  <span className="text-[13px] text-muted">{b.covers} coperti</span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <span className="font-bold tabular-nums">{formatEuro(t.total)}</span>
                  <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {mine ? (
        <section className="mt-4 space-y-3 rounded-control border-2 border-border bg-surface p-3">
          <h2 className="text-[13px] font-extrabold tracking-wide text-muted uppercase">Nuovo conto</h2>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={`Conto ${bills.length + 1} (nome facoltativo)`}
            maxLength={40}
            className="min-h-12 w-full rounded-control border-2 border-border bg-surface px-3 text-base focus:border-primary focus:outline-none"
          />
          <div className="flex items-center gap-3">
            <span className="font-semibold">Coperti</span>
            <QuantityStepper value={covers} onChange={setCovers} min={0} max={60} label="Coperti" />
          </div>
          {error && <p role="alert" className="text-[13px] font-semibold text-danger">{error}</p>}
          <Button size="L" block onClick={() => void openBill()}>
            Apri conto e ordina
          </Button>
        </section>
      ) : (
        <p className="mt-4 text-center text-[13px] text-muted">Puoi vedere questo tavolo ma non modificarlo.</p>
      )}
    </Shell>
  );
}
