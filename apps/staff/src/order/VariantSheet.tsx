import { formatEuro, multiply } from "@plateform/domain";
import { Button, Chip, QuantityStepper, Sheet } from "@plateform/ui";
import { useEffect, useState } from "react";
import { unitPriceFor, variantError, type Customisation } from "./cart.js";
import type { Product } from "./types.js";

export interface VariantSheetProps {
  product: Product | null;
  onClose: () => void;
  onAdd: (product: Product, customisation: Customisation, quantity: number) => void;
}

/** Shown only for products that have variants or removable ingredients. */
export function VariantSheet({ product, onClose, onAdd }: VariantSheetProps) {
  const [variantIds, setVariantIds] = useState<string[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    setVariantIds([]);
    setRemoved([]);
    setNote("");
    setQuantity(1);
  }, [product?.id]);

  if (!product) return <Sheet open={false} title="" onClose={onClose}>{null}</Sheet>;

  const error = variantError(product, variantIds);
  const unit = unitPriceFor(product, variantIds);

  function toggleOption(groupId: string, optionId: string) {
    const group = product?.variantGroups.find((g) => g.id === groupId);
    if (!group) return;
    setVariantIds((current) => {
      if (current.includes(optionId)) return current.filter((id) => id !== optionId);
      if (group.max === 1) {
        const others = group.options.map((o) => o.id);
        return [...current.filter((id) => !others.includes(id)), optionId];
      }
      const chosen = group.options.filter((o) => current.includes(o.id)).length;
      return chosen >= group.max ? current : [...current, optionId];
    });
  }

  return (
    <Sheet
      open
      title={product.name}
      onClose={onClose}
      footer={
        <div className="flex items-center gap-3">
          <QuantityStepper value={quantity} onChange={setQuantity} min={1} label="Quantità" />
          <Button
            size="L"
            block
            disabled={error !== null}
            onClick={() => onAdd(product, { variantIds, removed, note }, quantity)}
          >
            Aggiungi · {formatEuro(multiply(unit, quantity))}
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {product.variantGroups.map((g) => (
          <fieldset key={g.id}>
            <legend className="mb-2 text-[13px] font-extrabold tracking-wide text-muted uppercase">
              {g.name} {g.min > 0 ? "· obbligatorio" : ""}
            </legend>
            <div className="flex flex-wrap gap-2">
              {g.options.map((o) => (
                <Chip key={o.id} selected={variantIds.includes(o.id)} onClick={() => toggleOption(g.id, o.id)}>
                  {o.name}
                  {o.surcharge > 0 && <span className="ml-1 font-semibold opacity-80">+{formatEuro(o.surcharge)}</span>}
                </Chip>
              ))}
            </div>
          </fieldset>
        ))}
        {product.removable.length > 0 && (
          <fieldset>
            <legend className="mb-2 text-[13px] font-extrabold tracking-wide text-muted uppercase">Togli</legend>
            <div className="flex flex-wrap gap-2">
              {product.removable.map((r) => (
                <Chip
                  key={r}
                  selected={removed.includes(r)}
                  onClick={() => setRemoved((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r]))}
                >
                  Senza {r}
                </Chip>
              ))}
            </div>
          </fieldset>
        )}
        <label className="block">
          <span className="mb-2 block text-[13px] font-extrabold tracking-wide text-muted uppercase">Nota per la cucina</span>
          <input
            value={note}
            maxLength={200}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Es. ben cotta, allergia…"
            className="min-h-12 w-full rounded-control border-2 border-border bg-surface px-3 text-base focus:border-primary focus:outline-none"
          />
        </label>
        {product.allergens.length > 0 && (
          <p className="text-[13px] text-muted">Allergeni: {product.allergens.join(", ")}</p>
        )}
        {error && <p className="text-[13px] font-semibold text-warning">{error}</p>}
      </div>
    </Sheet>
  );
}
