import type { ReactNode } from "react";

/** Stato vuoto / errore con un'azione chiara (§6.5). */
export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-2 rounded-control border-2 border-dashed border-border bg-surface px-6 py-10 text-center">
      {icon && <span className="text-muted">{icon}</span>}
      <p className="text-lg font-extrabold text-text">{title}</p>
      {children && <div className="max-w-md text-[15px] text-muted">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Riquadro numerico della dashboard: etichetta, valore grande, nota. */
export function StatCard({ label, value, note, tone = "default" }: { label: string; value: string; note?: string; tone?: "default" | "warning" | "danger" }) {
  const color = tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-text";
  return (
    <div className="grid gap-1 rounded-control border-2 border-border bg-surface p-4">
      <span className="text-[13px] font-bold tracking-wide text-muted uppercase">{label}</span>
      <span className={`text-[28px] leading-tight font-extrabold ${color}`}>{value}</span>
      {note && <span className="text-[13px] text-muted">{note}</span>}
    </div>
  );
}
