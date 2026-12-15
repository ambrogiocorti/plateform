import { Minus, Plus } from "lucide-react";

export interface QuantityStepperProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  label: string;
}

export function QuantityStepper({ value, onChange, min = 0, max = 99, label }: QuantityStepperProps) {
  return (
    <div className="inline-flex items-center rounded-control border-2 border-border bg-surface" role="group" aria-label={label}>
      <button
        type="button"
        className="grid size-12 place-items-center text-text disabled:opacity-40"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label={`Togli uno: ${label}`}
      >
        <Minus size={20} aria-hidden />
      </button>
      <output className="min-w-8 text-center text-lg font-extrabold tabular-nums" aria-live="polite">
        {value}
      </output>
      <button
        type="button"
        className="grid size-12 place-items-center text-primary disabled:opacity-40"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label={`Aggiungi uno: ${label}`}
      >
        <Plus size={20} aria-hidden />
      </button>
    </div>
  );
}
