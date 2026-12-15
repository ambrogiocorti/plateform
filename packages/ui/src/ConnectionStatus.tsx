import { CloudOff, Cloud, Server, ServerOff, RefreshCw } from "lucide-react";
import { cx } from "./cx.js";

export interface ConnectionState {
  hub: boolean;
  internet: boolean;
  /** Events waiting to be synchronised to the cloud. */
  pending: number;
}

/**
 * Compact hub/Internet indicator, always visible (§3.3, §6.1). Designed for the
 * dark navigation bar.
 */
export function ConnectionStatus({ state, className }: { state: ConnectionState; className?: string }) {
  return (
    <div className={cx("flex items-center gap-2 text-[13px] font-semibold", className)} role="status" aria-live="polite">
      <span className={cx("inline-flex items-center gap-1", state.hub ? "text-on-nav" : "text-[#FF8A80]")}>
        {state.hub ? <Server size={14} aria-hidden /> : <ServerOff size={14} aria-hidden />}
        {state.hub ? "Hub" : "Hub assente"}
      </span>
      <span className={cx("inline-flex items-center gap-1", state.internet ? "text-on-nav/80" : "text-[#F2C26B]")}>
        {state.internet ? <Cloud size={14} aria-hidden /> : <CloudOff size={14} aria-hidden />}
        {state.internet ? "Online" : "Senza Internet"}
      </span>
      {state.pending > 0 && (
        <span className="inline-flex items-center gap-1 text-on-nav/80">
          <RefreshCw size={14} aria-hidden />
          {state.pending} in attesa
        </span>
      )}
    </div>
  );
}

/** Full-width banner shown when the hub is unreachable: work cannot be saved. */
export function HubOfflineBanner({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <div role="alert" className="bg-danger px-4 py-2 text-center text-sm font-bold text-on-primary">
      Hub non raggiungibile: controlla di essere sulla rete Plateform. Le modifiche non sono ancora salvate.
    </div>
  );
}
