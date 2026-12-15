import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "./cx.js";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "M" | "L" | "XL";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  block?: boolean;
}

const variants: Record<ButtonVariant, string> = {
  primary: "bg-primary text-on-primary hover:bg-primary-hover",
  secondary: "bg-surface text-text border-2 border-border hover:border-primary",
  ghost: "bg-transparent text-text hover:bg-primary-soft",
  danger: "bg-danger text-on-primary hover:opacity-90",
};

// Touch targets: ≥48px everywhere, 56–64px for kitchen, cash desk and counter (§6.1).
const sizes: Record<ButtonSize, string> = {
  M: "min-h-12 px-4 text-[15px]",
  L: "min-h-14 px-5 text-base",
  XL: "min-h-16 px-6 text-lg",
};

export function Button({
  variant = "primary",
  size = "M",
  icon,
  block,
  className,
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-control font-bold transition-colors duration-150",
        "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary",
        "disabled:cursor-not-allowed disabled:opacity-50",
        variants[variant],
        sizes[size],
        block && "w-full",
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}
