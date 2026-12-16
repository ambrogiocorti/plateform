import { ChevronRight, MonitorSmartphone, type LucideIcon } from "lucide-react";
import { Shell } from "../Shell.js";
import { go } from "../../lib/route.js";

interface Entry {
  to: string;
  title: string;
  text: string;
  icon: LucideIcon;
}

const ENTRIES: Entry[] = [
  { to: "gestione/dispositivi", title: "Dispositivi", text: "Associa telefoni e PC, revoca quelli persi.", icon: MonitorSmartphone },
];

/** Indice della gestione di sede. Le altre sezioni (catalogo, sala, personale, moduli) arrivano con il backoffice. */
export function Manage() {
  return (
    <Shell title="Gestione" subtitle="Impostazioni della sede">
      <ul className="grid max-w-4xl gap-3 sm:grid-cols-2">
        {ENTRIES.map((e) => (
          <li key={e.to}>
            <button
              type="button"
              onClick={() => go(e.to)}
              className="flex min-h-24 w-full items-center gap-4 rounded-control border-2 border-border bg-surface p-4 text-left hover:border-primary focus-visible:outline-3 focus-visible:outline-primary"
            >
              <span className="grid size-12 place-items-center rounded-control bg-primary-soft text-primary">
                <e.icon size={24} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[17px] font-bold">{e.title}</span>
                <span className="block text-[14px] text-muted">{e.text}</span>
              </span>
              <ChevronRight size={20} className="text-muted" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </Shell>
  );
}
