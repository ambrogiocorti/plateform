import { billTotals, cents, formatEuro } from "@plateform/domain";
import { Button, EmptyState, StatCard, StatusBadge } from "@plateform/ui";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useHub } from "../../hub/HubProvider.js";
import { go } from "../../lib/route.js";
import { Shell } from "../Shell.js";

const LATE_MINUTES = 20;

/** Dashboard dell'admin di sede: andamento di oggi e anomalie (§6.6). */
export function Today() {
  const { snapshot } = useHub();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  if (!snapshot?.config) return <Shell title="Oggi">Caricamento…</Shell>;
  const { config, day } = snapshot;

  const open = snapshot.bills.filter((b) => b.status !== "CLOSED");
  const covers = open.filter((b) => b.tableId).reduce((n, b) => n + b.covers, 0);
  const toCollect = open.reduce((n, b) => n + billTotals(b).due, 0);
  const inKitchen = snapshot.items.filter((i) => i.status === "SENT" || i.status === "IN_PREPARATION");
  const late = inKitchen.filter((i) => i.sentAt && now - Date.parse(i.sentAt) > LATE_MINUTES * 60_000);
  const billRequested = open.filter((b) => b.status === "BILL_REQUESTED");
  const productName = new Map(config.products.map((p) => [p.id, p.name]));
  const soldOut = snapshot.counters.filter((c) => c.soldOut || c.remaining === 0);
  const low = snapshot.counters.filter((c) => !c.soldOut && c.remaining !== null && c.remaining > 0 && c.remaining <= 5);
  const tableLabel = new Map(config.tables.map((t) => [t.id, t.label]));

  const anomalies: { text: string; action?: { label: string; to: string } }[] = [
    ...late.slice(0, 5).map((i) => ({
      text: `${i.name} in attesa da ${Math.floor((now - Date.parse(i.sentAt ?? "")) / 60_000)} minuti`,
      action: { label: "Apri cucina", to: "cucina" },
    })),
    ...billRequested.map((b) => ({
      text: `Conto richiesto: ${b.tableId ? (tableLabel.get(b.tableId) ?? b.name) : b.name}`,
      action: { label: "Vai in cassa", to: `cassa/conto/${b.id}` },
    })),
    ...(day ? [] : [{ text: "La cassa non è ancora aperta: niente pagamenti finché non si apre la giornata.", action: { label: "Apri cassa", to: "cassa" } }]),
  ];

  return (
    <Shell title="Oggi" subtitle={`${config.venueName} · ${new Date(now).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" })}`}>
      <div className="grid gap-5">
        <section aria-label="Numeri della serata" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Incassato" value={day ? formatEuro(cents(day.total)) : "—"} note={day ? `${day.paymentsCount} pagamenti` : "Cassa chiusa"} />
          <StatCard label="Da incassare" value={formatEuro(cents(toCollect))} note={`${open.length} conti aperti`} />
          <StatCard label="Coperti in sala" value={String(covers)} note={`${new Set(open.map((b) => b.tableId).filter(Boolean)).size} tavoli occupati`} />
          <StatCard label="Piatti in cucina" value={String(inKitchen.length)} note={late.length ? `${late.length} oltre ${LATE_MINUTES} minuti` : "Nessun ritardo"} tone={late.length ? "warning" : "default"} />
        </section>

        <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
          <section className="grid content-start gap-3">
            <h2 className="text-[18px] font-extrabold tracking-wide uppercase">Da guardare</h2>
            {anomalies.length === 0 ? (
              <EmptyState icon={<CheckCircle2 size={32} aria-hidden />} title="Tutto regolare">
                Nessun ritardo in cucina e nessun conto in attesa.
              </EmptyState>
            ) : (
              <ul className="grid gap-2">
                {anomalies.map((a, i) => (
                  <li key={i} className="flex items-center gap-3 rounded-control border-2 border-border bg-surface p-3">
                    <AlertTriangle size={20} className="shrink-0 text-warning" aria-hidden />
                    <span className="flex-1 text-[15px] font-semibold">{a.text}</span>
                    {a.action && (
                      <Button variant="secondary" onClick={() => go(a.action!.to)}>
                        {a.action.label}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="grid content-start gap-3">
            <h2 className="text-[18px] font-extrabold tracking-wide uppercase">Porzioni</h2>
            {soldOut.length + low.length === 0 ? (
              <p className="rounded-control border-2 border-border bg-surface p-4 text-[15px] text-muted">Nessun piatto esaurito o in esaurimento.</p>
            ) : (
              <ul className="grid gap-2">
                {soldOut.map((c) => (
                  <li key={c.productId} className="flex items-center justify-between rounded-control border-2 border-border bg-surface p-3">
                    <span className="font-semibold">{productName.get(c.productId) ?? "Piatto"}</span>
                    <StatusBadge tone="danger">Esaurito</StatusBadge>
                  </li>
                ))}
                {low.map((c) => (
                  <li key={c.productId} className="flex items-center justify-between rounded-control border-2 border-border bg-surface p-3">
                    <span className="font-semibold">{productName.get(c.productId) ?? "Piatto"}</span>
                    <StatusBadge tone="warning">Ultime {c.remaining}</StatusBadge>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </Shell>
  );
}
