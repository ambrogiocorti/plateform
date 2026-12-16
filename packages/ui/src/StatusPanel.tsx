import { cx } from "./cx.js";
import type { ConnectionState } from "./ConnectionStatus.js";

/**
 * Riquadro di stato della barra laterale (§6.3): hub, Internet, eventi in attesa.
 * Colore + etichetta, mai solo colore.
 */
export function StatusPanel({ state, extra }: { state: ConnectionState; extra?: string }) {
  const tone = !state.hub ? "bad" : !state.internet ? "warn" : "ok";
  const title = !state.hub ? "Hub non raggiungibile" : state.internet ? "Hub e Internet attivi" : "Hub di sede attivo";
  const detail = !state.hub
    ? "Controlla la rete Plateform"
    : [state.internet ? (state.pending ? null : "Sincronizzato") : "Internet assente", state.pending ? `${state.pending} in attesa` : null]
        .filter(Boolean)
        .join(" · ");
  return (
    <div role="status" aria-live="polite" className="grid gap-1 rounded-control bg-nav-2 p-3 text-[13px]">
      <span className="flex items-center gap-2 font-semibold text-on-nav">
        <span
          aria-hidden
          className={cx("size-2 rounded-full", tone === "ok" && "bg-[#3BC97A]", tone === "warn" && "bg-[#F2C26B]", tone === "bad" && "bg-[#FF8A80]")}
        />
        {title}
      </span>
      <span className="text-[#9FB0CC]">{detail}</span>
      {extra && <span className="text-[#9FB0CC]">{extra}</span>}
    </div>
  );
}
