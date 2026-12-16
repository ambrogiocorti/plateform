import * as RadixSwitch from "@radix-ui/react-switch";
import { useId } from "react";
import { cx } from "./cx.js";

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

/** Interruttore accessibile (Radix) con etichetta e descrizione. */
export function Switch({ checked, onCheckedChange, label, description, disabled }: SwitchProps) {
  const id = useId();
  return (
    <div className="flex min-h-14 items-center gap-4">
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block text-[15px] font-bold text-text">
          {label}
        </label>
        {description && <p className="text-[13px] text-muted">{description}</p>}
      </div>
      <RadixSwitch.Root
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        className={cx(
          "relative h-8 w-14 shrink-0 rounded-full border-2 transition-colors duration-150",
          "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50",
          checked ? "border-primary bg-primary" : "border-border bg-bg",
        )}
      >
        <RadixSwitch.Thumb
          className={cx(
            "block size-6 rounded-full bg-surface shadow transition-transform duration-150",
            checked ? "translate-x-[26px]" : "translate-x-[2px]",
          )}
        />
      </RadixSwitch.Root>
    </div>
  );
}
