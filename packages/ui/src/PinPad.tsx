import { Delete } from "lucide-react";
import { useEffect } from "react";
import { cx } from "./cx.js";

export interface PinPadProps {
  value: string;
  onChange: (v: string) => void;
  onSubmit: (v: string) => void;
  length?: { min: number; max: number };
  disabled?: boolean;
  label?: string;
}

/** Tastierino PIN da 4–6 cifre, tasti da 64 px, funziona anche con la tastiera fisica. */
export function PinPad({ value, onChange, onSubmit, length = { min: 4, max: 6 }, disabled, label = "PIN" }: PinPadProps) {
  const press = (d: string) => {
    if (disabled || value.length >= length.max) return;
    onChange(value + d);
  };
  const back = () => !disabled && onChange(value.slice(0, -1));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (disabled) return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") back();
      else if (e.key === "Enter" && value.length >= length.min) onSubmit(value);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
  const keyClass =
    "grid h-16 place-items-center rounded-control border-2 border-border bg-surface text-2xl font-bold text-text transition-colors duration-100 hover:border-primary active:bg-primary-soft focus-visible:outline-3 focus-visible:outline-primary disabled:opacity-50";
  return (
    <div className="grid gap-4">
      <div className="flex justify-center gap-3" role="img" aria-label={`${label}: ${value.length} cifre inserite`}>
        {Array.from({ length: length.max }, (_, i) => (
          <span
            key={i}
            className={cx(
              "size-4 rounded-full border-2",
              i < value.length ? "border-primary bg-primary" : i < length.min ? "border-muted" : "border-border",
            )}
          />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2.5">
        {keys.map((k) => (
          <button key={k} type="button" className={keyClass} onClick={() => press(k)} disabled={disabled}>
            {k}
          </button>
        ))}
        <button type="button" className={keyClass} onClick={back} disabled={disabled} aria-label="Cancella una cifra">
          <Delete size={24} aria-hidden />
        </button>
        <button type="button" className={keyClass} onClick={() => press("0")} disabled={disabled}>
          0
        </button>
        <button
          type="button"
          className={cx(keyClass, "border-primary bg-primary text-lg text-on-primary hover:bg-primary-hover")}
          onClick={() => onSubmit(value)}
          disabled={disabled || value.length < length.min}
        >
          Entra
        </button>
      </div>
    </div>
  );
}
