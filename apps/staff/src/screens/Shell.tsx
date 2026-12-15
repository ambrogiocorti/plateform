import { ConnectionStatus } from "@plateform/ui";
import { ChevronLeft, LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { useHub } from "../hub/HubProvider.js";

/** Dark navigation header used by the staff screens on the phone. */
export function Shell({ title, subtitle, onBack, children, actions }: { title: string; subtitle?: string; onBack?: () => void; children: ReactNode; actions?: ReactNode }) {
  const { connected, user, logout } = useHub();
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col bg-bg">
      <header className="sticky top-0 z-20 bg-nav px-2 pt-[max(env(safe-area-inset-top),8px)] pb-2 text-on-nav">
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
            <p className="truncate text-[13px] text-on-nav/75">{subtitle ?? user.name}</p>
          </div>
          <ConnectionStatus state={{ hub: connected, internet: true, pending: 0 }} />
          {!onBack && (
            <button type="button" aria-label="Esci" onClick={logout} className="grid size-12 place-items-center text-on-nav/80">
              <LogOut size={20} aria-hidden />
            </button>
          )}
        </div>
      </header>
      {!connected && (
        <p role="alert" className="bg-danger px-4 py-2 text-center text-sm font-bold text-on-primary">
          Hub non raggiungibile: controlla di essere sulla rete Plateform.
        </p>
      )}
      {actions}
      <main className="flex-1 p-3">{children}</main>
    </div>
  );
}
