import { billTotals, formatEuro } from "@plateform/domain";
import { StatusBadge } from "@plateform/ui";
import { useHub } from "../../hub/HubProvider.js";
import { go } from "../../lib/route.js";

export function BillsToCollect() {
  const { snapshot } = useHub();
  if (!snapshot?.config) return null;
  const tables = new Map(snapshot.config.tables.map((t) => [t.id, t.label]));
  const bills = snapshot.bills
    .filter((b) => b.status !== "CLOSED")
    .map((b) => ({ b, t: billTotals(b) }))
    .sort((x, y) => Number(y.b.status === "BILL_REQUESTED") - Number(x.b.status === "BILL_REQUESTED"));
  return (
    <ul className="mx-auto grid max-w-3xl gap-2">
      {bills.length === 0 && <li className="py-10 text-center text-muted">Nessun conto da incassare.</li>}
      {bills.map(({ b, t }) => (
        <li key={b.id}>
          <button
            type="button"
            onClick={() => go(`cassa/conto/${b.id}`)}
            className="flex min-h-16 w-full items-center justify-between gap-3 rounded-control border-2 border-border bg-surface p-3 text-left"
          >
            <span>
              <span className="block text-lg font-extrabold">{b.tableId ? tables.get(b.tableId) : "Banco"} · {b.name}</span>
              <span className="text-[13px] text-muted">{b.covers} coperti · totale {formatEuro(t.total)}</span>
            </span>
            <span className="flex flex-col items-end gap-1">
              <span className="text-xl font-extrabold tabular-nums">{formatEuro(t.due)}</span>
              {b.status === "BILL_REQUESTED" && <StatusBadge tone="warning">Conto richiesto</StatusBadge>}
              {b.status === "PARTIALLY_PAID" && <StatusBadge tone="info">Pagato in parte</StatusBadge>}
              {b.status === "PAID" && <StatusBadge tone="success">Da chiudere</StatusBadge>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
