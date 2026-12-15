import type { ButtonHTMLAttributes } from "react";
import { cx } from "./cx.js";

export interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
}

export function Chip({ selected, className, children, ...rest }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cx(
        "min-h-11 shrink-0 rounded-full border-2 px-4 text-[15px] font-bold whitespace-nowrap transition-colors duration-150",
        "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary",
        selected ? "border-primary bg-primary text-on-primary" : "border-border bg-surface text-text",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
