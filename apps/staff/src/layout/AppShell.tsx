import { Logo, StatusPanel, cx } from "@plateform/ui";
import { ArrowLeftRight } from "lucide-react";
import { NavLink, Outlet } from "react-router";
import { useAuth } from "../auth/AuthProvider.js";
import { roleLabel } from "../auth/AccessScreen.js";
import { useHub } from "../hub/HubProvider.js";
import { useOnline } from "../lib/useOnline.js";
import { navFor } from "./nav.js";

/**
 * Struttura «Operativo deciso» (§6.3): su tablet e PC barra laterale blu notte con
 * logo, aree e riquadro di stato; sul telefono la pagina usa la propria intestazione.
 */
export function AppShell() {
  const { session, switchOperator } = useAuth();
  const { connected, snapshot } = useHub();
  const online = useOnline();
  const items = navFor(session.user.roles);
  return (
    <div className="flex min-h-dvh bg-bg">
      <nav aria-label="Aree" className="sticky top-0 hidden h-dvh w-[232px] shrink-0 flex-col gap-1.5 bg-nav px-4 py-6 md:flex">
        <div className="px-2 pb-6">
          <Logo />
        </div>
        {items.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            className={({ isActive }) =>
              cx(
                "flex min-h-12 items-center gap-3 rounded-control px-3 text-[15px] font-semibold transition-colors duration-150",
                "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary-soft",
                isActive ? "bg-[#245EDB] text-white" : "text-[#C9D5EA] hover:bg-nav-2 hover:text-white",
              )
            }
          >
            <n.icon size={20} aria-hidden />
            {n.label}
          </NavLink>
        ))}
        <div className="mt-auto grid gap-2">
          <StatusPanel state={{ hub: connected, internet: online, pending: snapshot?.pendingSync ?? 0 }} />
          <div className="flex items-center gap-2 rounded-control px-2 py-1">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-bold text-white">{session.user.name}</p>
              <p className="truncate text-[12px] text-[#9FB0CC]">{roleLabel(session.user.roles)}</p>
            </div>
            <button
              type="button"
              onClick={() => void switchOperator()}
              aria-label="Cambia operatore"
              title="Cambia operatore"
              className="grid size-11 place-items-center rounded-control text-[#C9D5EA] hover:bg-nav-2 hover:text-white focus-visible:outline-3 focus-visible:outline-primary-soft"
            >
              <ArrowLeftRight size={20} aria-hidden />
            </button>
          </div>
        </div>
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <Outlet />
      </div>
    </div>
  );
}
