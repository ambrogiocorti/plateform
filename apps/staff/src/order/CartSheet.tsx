import { formatEuro, multiply } from "@plateform/domain";
import { Button, QuantityStepper, Sheet } from "@plateform/ui";
import { Send } from "lucide-react";
import { byCourse, cartTotal, moveToCourse, setQuantity, type Cart } from "./cart.js";

export interface CartSheetProps {
  open: boolean;
  cart: Cart;
  courses: number;
  onChange: (cart: Cart) => void;
  onClose: () => void;
  onSend: () => void;
}

export function CartSheet({ open, cart, courses, onChange, onClose, onSend }: CartSheetProps) {
  return (
    <Sheet
      open={open}
      title="Riepilogo comanda"
      onClose={onClose}
      footer={
        <Button size="L" block icon={<Send size={20} aria-hidden />} onClick={onSend} disabled={cart.lines.length === 0}>
          Invia in cucina · {formatEuro(cartTotal(cart))}
        </Button>
      }
    >
      {cart.lines.length === 0 && <p className="py-6 text-center text-muted">Nessun piatto nel riepilogo.</p>}
      {byCourse(cart).map(({ course, lines }) => (
        <section key={course} className="mb-4">
          <h3 className="mb-2 text-[13px] font-extrabold tracking-wide text-muted uppercase">Uscita {course}</h3>
          <ul className="space-y-2">
            {lines.map((l) => (
              <li key={l.key} className="rounded-control border-2 border-border p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold">{l.name}</p>
                    {(l.variantNames.length > 0 || l.removed.length > 0 || l.note) && (
                      <p className="text-[13px] text-muted">
                        {[...l.variantNames, ...l.removed.map((r) => `senza ${r}`), l.note && `«${l.note}»`]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                  </div>
                  <span className="font-bold tabular-nums">{formatEuro(multiply(l.unitPrice, l.quantity))}</span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <QuantityStepper value={l.quantity} onChange={(q) => onChange(setQuantity(cart, l.key, q))} label={l.name} />
                  <label className="flex items-center gap-2 text-[13px] font-semibold text-muted">
                    Uscita
                    <select
                      value={l.course}
                      onChange={(e) => onChange(moveToCourse(cart, l.key, Number(e.target.value)))}
                      className="min-h-12 rounded-control border-2 border-border bg-surface px-2 text-base text-text"
                    >
                      {Array.from({ length: courses }, (_, i) => i + 1).map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Sheet>
  );
}
