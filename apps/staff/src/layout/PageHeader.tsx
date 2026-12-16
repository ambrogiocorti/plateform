import { ConnectionStatus } from "@plateform/ui";
import { ArrowLeftRight, ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { useAuth } from "../auth/AuthProvider.js";
import { useHub } from "../hub/HubProvider.js";
import { useOnline } from "../lib/useOnline.js";

/**
 * Intestazione di pagina. Telefono: barra blu notte con indietro, titolo, stato e
 * cambio operatore. Tablet/PC: titolo grande sullo sfondo chiaro (la barra laterale
 * mostra stato e operatore).
 */
export function PageHeader({ title, subtitle, onBack, actions, tabs }: { title: string; subtitle?: string | undefined; onBack?: (() => void) | undefined; actions?: ReactNode; tabs?: ReactNode }) {
  const { connected, snapshot } = useHub();
  const { session, switchOperator } = useAuth();
  const online = useOnline();
  return (
    <>
      <header className="sticky top-0 z-20 bg-nav px-2 pt-[max(env(safe-area-inset-top),8px)] pb-2 text-on-nav md:hidden">
        <div className="flex items-center gap-1">
          {onBack ? (
            <button type="button" aria-label="Indietro" onClick={onBack} className="grid size-12 place-items-center">
              <ChevronLeft size={26} aria-hidden />
            </button>
          ) : (
            <span className="w-3" />
          )}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[22px] leading-tight font-extrabold">{title}</h1>
            <p className="truncate text-[13px] text-on-nav/75">{subtitle ?? session.user.name}</p>
          </div>
          <ConnectionStatus state={{ hub: connected, internet: online, pending: snapshot?.pendingSync ?? 0 }} />
          {!onBack && (
            <button type="button" aria-label="Cambia operatore" onClick={() => void switchOperator()} className="grid size-12 place-items-center text-on-nav/80">
              <ArrowLeftRight size={20} aria-hidden />
            </button>
          )}
        </div>
        {tabs && <div className="pf-scroll-hidden flex gap-2 overflow-x-auto px-2 pt-2">{tabs}</div>}
      </header>
      <header className="hidden items-end gap-4 px-6 pt-6 pb-2 md:flex">
        {onBack && (
          <button
            type="button"
            aria-label="Indietro"
            onClick={onBack}
            className="grid size-12 shrink-0 place-items-center rounded-control border-2 border-border bg-surface hover:border-primary focus-visible:outline-3 focus-visible:outline-primary"
          >
            <ChevronLeft size={24} aria-hidden />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[26px] leading-tight font-extrabold">{title}</h1>
          {subtitle && <p className="truncate text-[15px] text-muted">{subtitle}</p>}
        </div>
        {tabs && <div className="flex gap-2">{tabs}</div>}
        {actions}
      </header>
      {!connected && (
        <p role="alert" className="bg-danger px-4 py-2 text-center text-sm font-bold text-on-primary md:mx-6 md:mt-2 md:rounded-control">
          Hub non raggiungibile: controlla di essere sulla rete Plateform. Le modifiche non sono ancora salvate.
        </p>
      )}
    </>
  );
}
