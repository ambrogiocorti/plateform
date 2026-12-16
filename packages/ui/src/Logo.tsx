import { cx } from "./cx.js";

/**
 * Marchio provvisorio (proposta A «Forchetta»). Le 3 proposte di logo definitivo
 * sono in docs/brand; questo componente le riceverà quando Ambrogio ne sceglie una.
 */
export function Logo({ size = 36, wordmark = true, tone = "dark", className }: { size?: number; wordmark?: boolean; tone?: "dark" | "light"; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2.5", className)}>
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden focusable="false">
        <rect width="64" height="64" rx="14" fill="#245EDB" />
        <path fill="#fff" fillRule="evenodd" d="M17 11h15a15 15 0 0 1 0 30h-3v10.5a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 17 51.5Zm12 8v14h3a7 7 0 0 0 0-14Z" />
        <path fill="#245EDB" d="M19.6 15h1.6v9h1.3v-9h1.6v9h1.3v-9h1.6v10.4a2.6 2.6 0 0 1-2.1 2.6V50h-2.9V28a2.6 2.6 0 0 1-2.4-2.6Z" />
      </svg>
      {wordmark && (
        <span className={cx("text-lg font-extrabold tracking-tight", tone === "dark" ? "text-on-nav" : "text-text")}>Plateform</span>
      )}
    </span>
  );
}
