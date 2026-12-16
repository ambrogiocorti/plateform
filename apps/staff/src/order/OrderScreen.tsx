import { formatEuro } from "@plateform/domain";
import { Button, Chip, ConnectionStatus, SearchField, StatusBadge, cx } from "@plateform/ui";
import { ChevronLeft, ListChecks, Plus, Send } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { searchProducts } from "../lib/search.js";
import {
  addToCart,
  cartCount,
  cartTotal,
  emptyCart,
  isOneTap,
  quantityOf,
  type Cart,
  type Customisation,
} from "./cart.js";
import { CartSheet } from "./CartSheet.js";
import type { Catalog, Product, TableContext } from "./types.js";
import { VariantSheet } from "./VariantSheet.js";

export interface OrderScreenProps {
  catalog: Catalog;
  table: TableContext;
  demo?: boolean;
  /** Sends the cart to the hub; resolves to an Italian error message or null. The cart is kept on error. */
  onSend?: (cart: Cart) => Promise<string | null>;
  onBack?: () => void;
  connection?: { hub: boolean; internet: boolean; pending: number };
  /** Later courses waiting for the waiter. */
  heldCourses?: Array<{ course: number; count: number }>;
  onFire?: (course: number) => Promise<string | null>;
  /** Items already sent on this bill. */
  sentCount?: number;
}

/** "auto" = each product goes to its own default course. */
type CourseChoice = "auto" | number;

/**
 * Waiter order screen on the phone — priority n.1 (prompt v2 §7.5, ORD-01).
 * Adding a dish without variants is a single tap; the main actions sit in the
 * bottom bar within thumb reach.
 */
export function OrderScreen({ catalog, table, demo, onSend, onBack, connection, heldCourses = [], onFire, sentCount = 0 }: OrderScreenProps) {
  const [sending, setSending] = useState(false);
  const [cart, setCart] = useState<Cart>(emptyCart);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [course, setCourse] = useState<CourseChoice>("auto");
  const [customising, setCustomising] = useState<Product | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const visible = useMemo(() => {
    const found = searchProducts(catalog.products, query);
    // While searching, ignore the category filter so «lasa» always finds Lasagne.
    return query.trim() || !category ? found : found.filter((p) => p.categoryId === category);
  }, [catalog.products, query, category]);

  const courseFor = (p: Product) => (course === "auto" ? p.course : course);

  function available(p: Product): number | null {
    if (p.soldOut) return 0;
    return p.remaining === null ? null : p.remaining - quantityOf(cart, p.id);
  }

  function add(p: Product, c?: Customisation, quantity = 1) {
    const left = available(p);
    if (left !== null && left < quantity) {
      setToast(left <= 0 ? `${p.name}: esaurito` : `${p.name}: restano solo ${left} porzioni`);
      return;
    }
    setCart((current) => addToCart(current, p, courseFor(p), c, quantity));
  }

  function onTapProduct(p: Product) {
    if (isOneTap(p)) add(p);
    else setCustomising(p);
  }

  async function send() {
    const n = cartCount(cart);
    if (!onSend) {
      setCart(emptyCart);
      setCartOpen(false);
      setToast(`Prova: ${n} piatti pronti da inviare.`);
      return;
    }
    setSending(true);
    const error = await onSend(cart);
    setSending(false);
    if (error) {
      // Never lose what the waiter typed: the cart stays as it is.
      setToast(error);
      return;
    }
    setCart(emptyCart);
    setCartOpen(false);
    setToast(`${n} piatti inviati`);
  }

  async function fire(course: number) {
    if (!onFire) return;
    const error = await onFire(course);
    setToast(error ?? `Uscita ${course} partita`);
  }

  const count = cartCount(cart);
  const total = cartTotal(cart);
  const categoryName = new Map(catalog.categories.map((c) => [c.id, c.name]));

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col bg-bg">
      <div className="sticky top-0 z-20">
      <header className="bg-nav px-2 pt-[max(env(safe-area-inset-top),8px)] pb-2 text-on-nav">
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Torna ai tavoli" className="grid size-12 place-items-center" onClick={onBack}>
            <ChevronLeft size={26} aria-hidden />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[22px] leading-tight font-extrabold">{table.tableLabel}</h1>
            <p className="truncate text-[13px] text-on-nav/75">
              {table.billName} · {table.covers} coperti{sentCount > 0 ? ` · ${sentCount} piatti inviati` : ""}
            </p>
          </div>
          <ConnectionStatus state={connection ?? { hub: true, internet: true, pending: 0 }} className="pr-2" />
        </div>
      </header>

      {heldCourses.length > 0 && (
        <div className="flex gap-2 overflow-x-auto bg-primary-soft px-3 py-2">
          {heldCourses.map((h) => (
            <Button key={h.course} size="M" onClick={() => void fire(h.course)}>
              Fai partire uscita {h.course} · {h.count}
            </Button>
          ))}
        </div>
      )}
      {demo && (
        <p style={{ background: "color-mix(in srgb, var(--pf-warning) 15%, var(--pf-surface))" }} className="px-4 py-1.5 text-center text-[13px] font-semibold text-warning">
          Dati di prova: questa schermata non è ancora collegata all'hub.
        </p>
      )}

      <div className="space-y-2 border-b border-border bg-bg px-3 pt-3 pb-2">
        <SearchField value={query} onChange={setQuery} label="Cerca piatto" placeholder="Cerca un piatto…" />
        <nav aria-label="Categorie" className="pf-scroll-hidden -mx-3 flex gap-2 overflow-x-auto px-3 pb-1">
          <Chip selected={!category} onClick={() => setCategory(null)}>
            Tutto
          </Chip>
          {catalog.categories.map((c) => (
            <Chip key={c.id} selected={category === c.id} onClick={() => setCategory(c.id)}>
              {c.name}
            </Chip>
          ))}
        </nav>
      </div>
      </div>

      <ul className="flex-1 divide-y divide-border pb-40" aria-label="Piatti">
        {visible.length === 0 && (
          <li className="px-4 py-10 text-center text-muted">Nessun piatto trovato per «{query}».</li>
        )}
        {visible.map((p) => {
          const inCart = quantityOf(cart, p.id);
          const left = available(p);
          const soldOut = left === 0 && inCart === 0;
          return (
            <li key={p.id} className={cx("flex items-center gap-3 bg-surface px-4 py-2", soldOut && "opacity-60")}>
              <button
                type="button"
                className="min-h-14 min-w-0 flex-1 text-left"
                onClick={() => onTapProduct(p)}
                disabled={soldOut}
              >
                <span className="block text-base leading-snug font-bold">{p.name}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
                  <span className="font-semibold text-text tabular-nums">{formatEuro(p.price)}</span>
                  {query && <span>{categoryName.get(p.categoryId)}</span>}
                  {!isOneTap(p) && <span>con scelta</span>}
                  {soldOut ? (
                    <StatusBadge tone="danger">Esaurito</StatusBadge>
                  ) : (
                    left !== null && left <= 10 && <StatusBadge tone="warning">Restano {left}</StatusBadge>
                  )}
                </span>
              </button>
              {inCart > 0 && (
                <span
                  className="grid min-w-8 place-items-center rounded-full bg-primary-soft px-2 py-1 text-[15px] font-extrabold text-primary tabular-nums"
                  aria-label={`${inCart} nel riepilogo`}
                >
                  {inCart}
                </span>
              )}
              <button
                type="button"
                onClick={() => onTapProduct(p)}
                disabled={soldOut}
                aria-label={`Aggiungi ${p.name}`}
                className="grid size-14 shrink-0 place-items-center rounded-control bg-primary text-on-primary active:bg-primary-hover disabled:bg-border"
              >
                <Plus size={28} strokeWidth={2.75} aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>

      <footer className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-xl border-t border-border bg-surface px-3 pt-2 pb-[max(env(safe-area-inset-bottom),12px)] shadow-[0_-4px_16px_rgba(21,36,59,0.08)]">
        <div role="radiogroup" aria-label="Uscita dei nuovi piatti" className="mb-2 flex items-center gap-1.5">
          <span className="mr-1 text-[13px] font-bold tracking-wide text-muted uppercase">Uscita</span>
          {(["auto", ...Array.from({ length: table.courses }, (_, i) => i + 1)] as CourseChoice[]).map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={course === c}
              onClick={() => setCourse(c)}
              className={cx(
                "min-h-10 flex-1 rounded-control border-2 text-[15px] font-bold",
                course === c ? "border-primary bg-primary-soft text-primary" : "border-border text-text",
              )}
            >
              {c === "auto" ? "Auto" : c}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            size="L"
            icon={<ListChecks size={20} aria-hidden />}
            onClick={() => setCartOpen(true)}
            disabled={count === 0}
            aria-label={`Riepilogo, ${count} piatti`}
          >
            {count}
          </Button>
          <Button size="L" block icon={<Send size={20} aria-hidden />} disabled={count === 0 || sending} onClick={() => void send()}>
            Invia in cucina · <span className="tabular-nums">{formatEuro(total)}</span>
          </Button>
        </div>
      </footer>

      <VariantSheet
        product={customising}
        onClose={() => setCustomising(null)}
        onAdd={(p, c, q) => {
          add(p, c, q);
          setCustomising(null);
        }}
      />
      <CartSheet
        open={cartOpen}
        cart={cart}
        courses={table.courses}
        onChange={setCart}
        onClose={() => setCartOpen(false)}
        onSend={() => void send()}
      />

      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-36 z-50 flex justify-center px-4">
        {toast && (
          <p
            className="pointer-events-auto max-w-md rounded-control bg-nav px-4 py-3 text-center text-[15px] font-semibold text-on-nav shadow-lg"
            onClick={() => setToast(null)}
          >
            {toast}
          </p>
        )}
      </div>
    </div>
  );
}
