import {
  Button,
  Chip,
  ConnectionStatus,
  EmptyState,
  Logo,
  PinPad,
  QuantityStepper,
  SearchField,
  StatCard,
  StatusBadge,
  StatusPanel,
  Switch,
  TextField,
} from "@plateform/ui";
import { Inbox, Send } from "lucide-react";
import { useState, type ReactNode } from "react";

function Story({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section className="grid gap-3 rounded-control border-2 border-border bg-surface p-4" aria-label={name}>
      <h3 className="text-[13px] font-extrabold tracking-wider text-muted uppercase">{name}</h3>
      <div className="flex flex-wrap items-start gap-3">{children}</div>
    </section>
  );
}

function Stories() {
  const [qty, setQty] = useState(2);
  const [on, setOn] = useState(true);
  const [pin, setPin] = useState("12");
  const [q, setQ] = useState("lasa");
  return (
    <div className="grid gap-4">
      <Story name="Pulsante · varianti e taglie">
        <Button>Primario</Button>
        <Button variant="secondary">Secondario</Button>
        <Button variant="ghost">Fantasma</Button>
        <Button variant="danger">Pericolo</Button>
        <Button size="L" icon={<Send size={20} aria-hidden />}>
          Invia in cucina
        </Button>
        <Button size="XL">Incassa e stampa</Button>
        <Button disabled>Disattivato</Button>
      </Story>
      <Story name="Campo, ricerca, interruttore">
        <div className="grid w-72 gap-3">
          <TextField label="Email" placeholder="nome@esempio.it" />
          <TextField label="Codice" error="Codice non valido o scaduto." defaultValue="12" />
        </div>
        <div className="w-72">
          <SearchField value={q} onChange={setQ} label="Cerca un piatto" />
        </div>
        <div className="w-80">
          <Switch checked={on} onCheckedChange={setOn} label="Uscite" description="Antipasti, primi, secondi in ordine" />
        </div>
      </Story>
      <Story name="Chip, badge, stepper">
        <Chip selected>Primi</Chip>
        <Chip>Secondi</Chip>
        <StatusBadge tone="success">Disponibile</StatusBadge>
        <StatusBadge tone="warning">Ultime 6</StatusBadge>
        <StatusBadge tone="danger">Esaurito</StatusBadge>
        <StatusBadge tone="info">In preparazione</StatusBadge>
        <QuantityStepper value={qty} onChange={setQty} label="Lasagne" />
      </Story>
      <Story name="Numeri e stati">
        <div className="w-56">
          <StatCard label="Incassato" value="1.234,50 €" note="86 pagamenti" />
        </div>
        <div className="w-56">
          <StatCard label="Piatti in cucina" value="14" note="3 oltre 20 minuti" tone="warning" />
        </div>
        <div className="w-80">
          <EmptyState icon={<Inbox size={32} aria-hidden />} title="Nessun conto da incassare" action={<Button variant="secondary">Aggiorna</Button>}>
            I conti richiesti dai tavoli compaiono qui.
          </EmptyState>
        </div>
      </Story>
      <Story name="Tastierino PIN">
        <div className="w-72">
          <PinPad value={pin} onChange={setPin} onSubmit={() => setPin("")} />
        </div>
      </Story>
    </div>
  );
}

/** Storie visive dei componenti, in chiaro e scuro (§6.4). Aperta su /design. */
export function DesignGallery() {
  return (
    <div className="min-h-dvh bg-bg">
      <header className="flex items-center gap-4 bg-nav px-6 py-4">
        <Logo />
        <span className="text-[15px] text-[#C9D5EA]">Design system · direzione «Operativo deciso»</span>
      </header>
      <div className="grid gap-6 p-6">
        <section className="grid gap-3">
          <h2 className="text-[18px] font-extrabold tracking-wide uppercase">Barra di stato</h2>
          <div className="flex flex-wrap gap-3 rounded-control bg-nav p-4">
            <div className="w-56">
              <StatusPanel state={{ hub: true, internet: true, pending: 0 }} />
            </div>
            <div className="w-56">
              <StatusPanel state={{ hub: true, internet: false, pending: 3 }} />
            </div>
            <div className="w-56">
              <StatusPanel state={{ hub: false, internet: false, pending: 0 }} />
            </div>
            <ConnectionStatus state={{ hub: true, internet: false, pending: 3 }} />
          </div>
        </section>
        <div className="grid gap-6 xl:grid-cols-2">
          <div className="grid content-start gap-3">
            <h2 className="text-[18px] font-extrabold tracking-wide uppercase">Tema chiaro</h2>
            <Stories />
          </div>
          <div data-theme="dark" className="grid content-start gap-3 rounded-ticket bg-bg p-4 text-text">
            <h2 className="text-[18px] font-extrabold tracking-wide uppercase">Tema scuro</h2>
            <Stories />
          </div>
        </div>
      </div>
    </div>
  );
}
