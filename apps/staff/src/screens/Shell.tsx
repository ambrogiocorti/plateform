import type { ReactNode } from "react";
import { PageHeader } from "../layout/PageHeader.js";

/** Pagina standard: intestazione responsive + contenuto. */
export function Shell({ title, subtitle, onBack, children, actions }: { title: string; subtitle?: string; onBack?: () => void; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col md:min-h-0">
      <PageHeader title={title} subtitle={subtitle} onBack={onBack} />
      {actions}
      <main className="flex-1 p-3 md:px-6 md:py-4">{children}</main>
    </div>
  );
}
