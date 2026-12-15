import { formatEuro, multiply, type PaymentMethod } from "@plateform/domain";
import { Button, SearchField, cx } from "@plateform/ui";
import { Minus, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toCatalog } from "../../hub/catalog.js";
import { useHub } from "../../hub/HubProvider.js";
import { uuid } from "../../hub/ids.js";
import { searchProducts } from "../../lib/search.js";
import { addToCart, cartTotal, emptyCart, isOneTap, quantityOf, setQuantity, type Cart } from "../../order/cart.js";
import type { Product } from "../../order/types.js";
import { VariantSheet } from "../../order/VariantSheet.js";
import { PaymentPanel } from "./PaymentPanel.js";

/** "Pagamento al banco prima": tiles, cart, pay, pickup number. */
export function Counter() {
  const { snapshot, send } = useHub();
  const [cart, setCart] = useState<Cart>(emptyCart);
  const [query, setQuery] = useState("");
  const [customising, setCustomising] = useState<Product | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pickup, setPickup] = useState<number | null>(null);
  const catalog = useMemo(() => (snapshot?.config ? toCatalog(snapshot.config, snapshot.counters) : null), [snapshot?.config, snapshot?.counters]);
  if (!catalog || !snapshot?.config) return null;
  const cardEnabled = snapshot.config.enabledModules.includes("CARD_AND_SATISPAY");
  const products = searchProducts(catalog.products, query);
  const total = cartTotal(cart);

  function add(p: Product, c?: Parameters<typeof addToCart>[3], q = 1) {
    const left = p.soldOut ? 0 : p.remaining === null ? null : p.remaining - quantityOf(cart, p.id);
    if (left !== null && left < q) return setMessage(left <= 0 ? `${p.name}: esaurito` : `${p.name}: restano ${left}`);
    setMessage(null);
    setCart((cur) => addToCart(cur, p, 1, c, q));
  }

  async function pay(method: PaymentMethod) {
    setBusy(true);
    const r = await send("counter.sale", {
      billId: uuid(),
      lines: cart.lines.map((l) => ({
        itemId: l.itemId,
        productId: l.productId,
        quantity: l.quantity,
        course: 1,
        variantIds: l.variantIds,
        removed: l.removed,
        ...(l.note ? { note: l.note } : {}),
      })),
      payments: [{ paymentId: uuid(), method, amount: total, tip: 0 }],
    });
    setBusy(false);
    if (!r.ok) return setMessage(r.error.message);
    const sold = r.events.find((e) => e.type === "counter.sold");
    setPickup((sold?.payload.pickupNumber as number | undefined) ?? null);
    setCart(emptyCart);
    setQuery("");
  }

  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_380px]">
      <section className="space-y-3">
        <SearchField value={query} onChange={setQuery} label="Cerca prodotto" placeholder="Cerca…" />
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2">
          {products.map((p) => {
            const out = p.soldOut || p.remaining === 0;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={out}
                  onClick={() => (isOneTap(p) ? add(p) : setCustomising(p))}
                  className="flex min-h-20 w-full flex-col justify-between rounded-control border-2 border-border bg-surface p-2 text-left disabled:opacity-50"
                >
                  <span className="leading-tight font-bold">{p.name}</span>
                  <span className="flex justify-between text-[13px]">
                    <span className="font-semibold tabular-nums">{formatEuro(p.price)}</span>
                    {out ? <span className="font-bold text-danger">Esaurito</span> : p.remaining !== null && p.remaining <= 10 && <span className="font-bold text-warning">{p.remaining}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <aside className="space-y-3">
        <section className="rounded-ticket border-2 border-border bg-surface p-3">
          <h2 className="mb-2 text-[13px] font-extrabold tracking-wide text-muted uppercase">Ordine al banco</h2>
          {cart.lines.length === 0 && <p className="py-4 text-center text-muted">Tocca i prodotti per aggiungerli.</p>}
          <ul className="divide-y divide-border">
            {cart.lines.map((l) => (
              <li key={l.key} className="flex items-center gap-2 py-1.5">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{l.name}</span>
                  {l.variantNames.length > 0 && <span className="text-[13px] text-muted">{l.variantNames.join(" · ")}</span>}
                </span>
                <button type="button" aria-label={`Togli ${l.name}`} className="grid size-11 place-items-center" onClick={() => setCart(setQuantity(cart, l.key, l.quantity - 1))}>
                  {l.quantity === 1 ? <Trash2 size={18} aria-hidden /> : <Minus size={18} aria-hidden />}
                </button>
                <span className="w-6 text-center font-extrabold tabular-nums">{l.quantity}</span>
                <button type="button" aria-label={`Aggiungi ${l.name}`} className="grid size-11 place-items-center text-primary" onClick={() => setCart(setQuantity(cart, l.key, l.quantity + 1))}>
                  <Plus size={18} aria-hidden />
                </button>
                <span className="w-20 text-right font-bold tabular-nums">{formatEuro(multiply(l.unitPrice, l.quantity))}</span>
              </li>
            ))}
          </ul>
        </section>
        {message && <p role="alert" className="rounded-control bg-warning/10 p-2 font-semibold text-warning">{message}</p>}
        <PaymentPanel title="Incasso" amount={total} cardEnabled={cardEnabled} busy={busy} actionLabel="Incassa e invia" onPay={(m) => void pay(m)} />
      </aside>
      <VariantSheet product={customising} onClose={() => setCustomising(null)} onAdd={(p, c, q) => { add(p, c, q); setCustomising(null); }} />
      {pickup !== null && (
        <button
          type="button"
          onClick={() => setPickup(null)}
          className={cx("fixed inset-0 z-50 grid place-items-center bg-nav/90 text-on-nav")}
          aria-label="Chiudi numero di ritiro"
        >
          <span className="text-center">
            <span className="block text-2xl font-bold">Numero di ritiro</span>
            <span className="block text-[120px] leading-none font-extrabold tabular-nums">{pickup}</span>
            <span className="mt-4 block text-lg text-on-nav/80">Tocca per il prossimo cliente</span>
          </span>
        </button>
      )}
    </div>
  );
}
