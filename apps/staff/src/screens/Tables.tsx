import { billTotals, cents, formatEuro, type Bill } from "@plateform/domain";
import { Chip, StatusBadge, cx } from "@plateform/ui";
import { useState } from "react";
import { useHub } from "../hub/HubProvider.js";
import { go } from "../lib/route.js";
import { Shell } from "./Shell.js";

export function tableState(bills: Bill[]) {
  const open = bills.filter((b) => b.status !== "CLOSED");
  if (open.length === 0) return { tone: "neutral" as const, label: "Libero" };
  if (open.some((b) => b.status === "BILL_REQUESTED")) return { tone: "warning" as const, label: "Conto richiesto" };
  if (open.some((b) => b.status === "PAID")) return { tone: "success" as const, label: "Pagato, da liberare" };
  return { tone: "info" as const, label: "Occupato" };
}

/** Waiter home: every table visible, the assigned ones first and marked. */
export function Tables() {
  const { snapshot, user } = useHub();
  const [onlyMine, setOnlyMine] = useState(true);
  if (!snapshot?.config) return <Shell title="Tavoli">Caricamento…</Shell>;
  const tables = snapshot.config.tables.filter((t) => !onlyMine || t.assignedWaiterIds.includes(user.id));
  return (
    <Shell
      title="Tavoli"
      actions={
        <div className="flex gap-2 px-3 pt-3">
          <Chip selected={onlyMine} onClick={() => setOnlyMine(true)}>I miei</Chip>
          <Chip selected={!onlyMine} onClick={() => setOnlyMine(false)}>Tutti</Chip>
        </div>
      }
    >
      {tables.length === 0 && <p className="py-10 text-center text-muted">Nessun tavolo assegnato a te. Guarda «Tutti».</p>}
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {tables.map((t) => {
          const bills = snapshot.bills.filter((b) => b.tableId === t.id && b.status !== "CLOSED");
          const st = tableState(bills);
          const mine = t.assignedWaiterIds.includes(user.id);
          const covers = bills.reduce((n, b) => n + b.covers, 0);
          const due = bills.reduce((n, b) => n + billTotals(b).due, 0);
          return (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => go(`tavolo/${t.id}`)}
                className={cx(
                  "flex min-h-24 w-full flex-col items-start gap-1 rounded-control border-2 bg-surface p-3 text-left",
                  mine ? "border-primary" : "border-border",
                )}
              >
                <span className="flex w-full items-center justify-between">
                  <span className="text-lg font-extrabold">{t.label}</span>
                  {mine && <span className="text-[12px] font-bold text-primary uppercase">Tuo</span>}
                </span>
                <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                {bills.length > 0 && (
                  <span className="text-[13px] text-muted tabular-nums">
                    {covers} coperti · {formatEuro(cents(due))}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </Shell>
  );
}
