import { isVisibleToKitchen } from "@plateform/domain";
import { Button, Chip, ConnectionStatus, Sheet, StatusBadge, cx } from "@plateform/ui";
import { Ban, Check, ChefHat, ArrowLeftRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useHub } from "../hub/HubProvider.js";
import { go } from "../lib/route.js";
import { useOnline } from "../lib/useOnline.js";
import type { HubItem } from "../hub/types.js";

function minutesSince(iso: string | null, now: number): number {
  return iso ? Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000)) : 0;
}

/**
 * Kitchen display: dark theme, tickets per bill ordered by waiting time,
 * filters by category, one big tap to move a dish forward (§6.3, §7.6).
 */
export function Kitchen() {
  const { snapshot, send, connected, user, logout } = useHub();
  const online = useOnline();
  const [filter, setFilter] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [soldOutOpen, setSoldOutOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const config = snapshot?.config;
  const categoryOf = useMemo(() => new Map(config?.products.map((p) => [p.id, p.categoryId]) ?? []), [config]);

  const tickets = useMemo(() => {
    if (!snapshot) return [];
    const visible = snapshot.items.filter(
      (i) => isVisibleToKitchen(i.status) && (!filter || categoryOf.get(i.productId) === filter),
    );
    const byBill = new Map<string, HubItem[]>();
    for (const i of visible) byBill.set(i.billId, [...(byBill.get(i.billId) ?? []), i]);
    return [...byBill.entries()]
      .map(([billId, items]) => {
        const bill = snapshot.bills.find((b) => b.id === billId);
        const table = config?.tables.find((t) => t.id === bill?.tableId);
        const oldest = items.reduce<string | null>((o, i) => (i.sentAt && (!o || i.sentAt < o) ? i.sentAt : o), null);
        return { billId, title: table?.label ?? "Banco", billName: bill?.name ?? "", items, oldest };
      })
      .sort((a, b) => (a.oldest ?? "").localeCompare(b.oldest ?? ""));
  }, [snapshot, filter, categoryOf, config]);

  async function advance(item: HubItem) {
    const action = item.status === "SENT" ? "start" : item.status === "IN_PREPARATION" ? "ready" : null;
    if (!action) return;
    const r = await send("item.transition", { itemId: item.id, action }, item.version);
    setError(r.ok ? null : r.error.message);
  }

  async function allReady(items: HubItem[]) {
    for (const i of items) {
      if (i.status === "READY") continue;
      const r = await send("item.transition", { itemId: i.id, action: "ready" });
      if (!r.ok) return setError(r.error.message);
    }
    setError(null);
  }

  return (
    <div data-theme="dark" className="min-h-dvh bg-bg text-text">
      <header className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-border bg-nav px-4 py-3 text-on-nav">
        <ChefHat size={26} aria-hidden />
        <h1 className="text-[22px] font-extrabold">Cucina</h1>
        <span className="text-[13px] text-on-nav/70">{user.name}</span>
        <nav aria-label="Filtri reparto" className="flex flex-1 gap-2 overflow-x-auto">
          <Chip selected={!filter} onClick={() => setFilter(null)}>Tutto</Chip>
          {config?.categories.map((c) => (
            <Chip key={c.id} selected={filter === c.id} onClick={() => setFilter(c.id)}>
              {c.name}
            </Chip>
          ))}
        </nav>
        <Button variant="secondary" icon={<Ban size={18} aria-hidden />} onClick={() => setSoldOutOpen(true)}>
          Esauriti
        </Button>
        <ConnectionStatus state={{ hub: connected, internet: online, pending: snapshot?.pendingSync ?? 0 }} />
        {user.roles.some((r) => r === "ADMIN" || r === "SUPER_ADMIN") && (
          <Button variant="ghost" className="text-on-nav" onClick={() => go("oggi")}>
            Esci dalla cucina
          </Button>
        )}
        <button type="button" aria-label="Cambia operatore" title="Cambia operatore" onClick={logout} className="grid size-12 place-items-center text-on-nav/80">
          <ArrowLeftRight size={20} aria-hidden />
        </button>
      </header>
      {!connected && (
        <p role="alert" className="bg-danger px-4 py-2 text-center font-bold text-on-primary">Hub non raggiungibile.</p>
      )}
      {error && (
        <p role="alert" className="bg-warning/20 px-4 py-2 text-center font-semibold text-warning" onClick={() => setError(null)}>
          {error}
        </p>
      )}
      <main className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3 p-3">
        {tickets.length === 0 && <p className="col-span-full py-20 text-center text-xl text-muted">Nessun piatto in attesa.</p>}
        {tickets.map((t) => {
          const mins = minutesSince(t.oldest, now);
          return (
            <article key={t.billId} className="flex flex-col rounded-ticket border-2 border-border bg-surface">
              <header
                className={cx(
                  "flex items-baseline justify-between gap-2 rounded-t-[8px] px-3 py-2",
                  mins >= 20 ? "bg-danger/25" : mins >= 10 ? "bg-warning/20" : "bg-primary-soft",
                )}
              >
                <h2 className="text-xl font-extrabold">{t.title}</h2>
                <span className="truncate text-[13px] text-muted">{t.billName}</span>
                <span className={cx("text-xl font-extrabold tabular-nums", mins >= 20 ? "text-danger" : mins >= 10 ? "text-warning" : "")}>
                  {mins}′
                </span>
              </header>
              <ul className="flex-1 divide-y divide-border">
                {t.items.map((i) => (
                  <li key={i.id}>
                    <button
                      type="button"
                      onClick={() => void advance(i)}
                      disabled={i.status === "READY"}
                      className={cx("flex min-h-16 w-full items-start gap-3 px-3 py-2 text-left", i.status === "READY" && "opacity-55")}
                    >
                      <span className="min-w-9 text-2xl font-extrabold tabular-nums">{i.quantity}×</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xl leading-snug font-bold">{i.name}</span>
                        {(i.variantNames.length > 0 || i.removed.length > 0 || i.note) && (
                          <span className="block text-base font-semibold text-warning">
                            {[...i.variantNames, ...i.removed.map((r) => `SENZA ${r}`), i.note && `«${i.note}»`].filter(Boolean).join(" · ")}
                          </span>
                        )}
                        <span className="text-[13px] text-muted">Uscita {i.course}</span>
                      </span>
                      {i.status === "SENT" && <StatusBadge tone="info">Da fare</StatusBadge>}
                      {i.status === "IN_PREPARATION" && <StatusBadge tone="warning">In preparazione</StatusBadge>}
                      {i.status === "READY" && <StatusBadge tone="success" icon={<Check size={14} aria-hidden />}>Pronto</StatusBadge>}
                    </button>
                  </li>
                ))}
              </ul>
              {t.items.some((i) => i.status !== "READY") && (
                <div className="p-2">
                  <Button size="L" block variant="primary" onClick={() => void allReady(t.items)}>
                    Tutto pronto
                  </Button>
                </div>
              )}
            </article>
          );
        })}
      </main>
      <Sheet open={soldOutOpen} title="Esauriti" onClose={() => setSoldOutOpen(false)}>
        <ul className="divide-y divide-border">
          {config?.products.map((p) => {
            const c = snapshot?.counters.find((x) => x.productId === p.id);
            const out = c?.soldOut ?? false;
            return (
              <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                <span>
                  <span className="block font-bold">{p.name}</span>
                  {c?.remaining != null && <span className="text-[13px] text-muted">Restano {c.remaining}</span>}
                </span>
                <Button
                  variant={out ? "danger" : "secondary"}
                  onClick={() => void send("product.setSoldOut", { productId: p.id, soldOut: !out })}
                >
                  {out ? "Esaurito" : "Disponibile"}
                </Button>
              </li>
            );
          })}
        </ul>
      </Sheet>
    </div>
  );
}
