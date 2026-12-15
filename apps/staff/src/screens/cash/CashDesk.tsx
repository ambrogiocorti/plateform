import { formatEuro, cents } from "@plateform/domain";
import { Button, Chip, ConnectionStatus } from "@plateform/ui";
import { LogOut, Wallet } from "lucide-react";
import { useState } from "react";
import { useHub } from "../../hub/HubProvider.js";
import { uuid } from "../../hub/ids.js";
import { go, useRoute } from "../../lib/route.js";
import { parseEuro } from "../../lib/money.js";
import { BillPay } from "./BillPay.js";
import { BillsToCollect } from "./BillsToCollect.js";
import { Counter } from "./Counter.js";
import { DayClose, DayCloseSummary, type ClosedSummary } from "./DayClose.js";

/** Cash desk for PC/tablet: counter sales, bills to collect, evening close. */
export function CashDesk() {
  const { snapshot, connected, user, logout } = useHub();
  const [, tab = "banco", id] = useRoute();
  const day = snapshot?.day ?? null;
  const [lastClose, setLastClose] = useState<ClosedSummary | null>(null);

  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <header className="sticky top-0 z-20 flex flex-wrap items-center gap-3 bg-nav px-4 py-3 text-on-nav">
        <Wallet size={24} aria-hidden />
        <h1 className="text-[22px] font-extrabold">Cassa</h1>
        <span className="text-[13px] text-on-nav/70">{user.name}</span>
        {day && (
          <nav className="flex flex-1 gap-2" aria-label="Sezioni cassa">
            <Chip selected={tab === "banco"} onClick={() => go("cassa/banco")}>Banco</Chip>
            <Chip selected={tab === "conti" || tab === "conto"} onClick={() => go("cassa/conti")}>Conti da incassare</Chip>
            <Chip selected={tab === "chiusura"} onClick={() => go("cassa/chiusura")}>Chiusura serata</Chip>
          </nav>
        )}
        {day && <span className="text-[13px] font-semibold tabular-nums text-on-nav/80">Incassato {formatEuro(cents(day.total))}</span>}
        <ConnectionStatus state={{ hub: connected, internet: true, pending: 0 }} />
        <button type="button" aria-label="Esci" onClick={logout} className="grid size-12 place-items-center text-on-nav/80">
          <LogOut size={20} aria-hidden />
        </button>
      </header>
      {!connected && <p role="alert" className="bg-danger px-4 py-2 text-center font-bold text-on-primary">Hub non raggiungibile.</p>}
      <main className="flex-1 p-3">
        {!snapshot ? (
          <p className="text-muted">Caricamento…</p>
        ) : lastClose ? (
          <DayCloseSummary s={lastClose} onDone={() => { setLastClose(null); go("cassa/banco"); }} />
        ) : !day ? (
          <OpenDay />
        ) : tab === "conti" ? (
          <BillsToCollect />
        ) : tab === "conto" && id ? (
          <BillPay billId={id} />
        ) : tab === "chiusura" ? (
          <DayClose onClosed={setLastClose} />
        ) : (
          <Counter />
        )}
      </main>
    </div>
  );
}

function OpenDay() {
  const { send } = useHub();
  const [float, setFloat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const value = parseEuro(float || "0");
  return (
    <section className="mx-auto mt-10 max-w-md space-y-4 rounded-ticket border-2 border-border bg-surface p-5">
      <h2 className="text-xl font-extrabold">Apri la cassa</h2>
      <p className="text-muted">Conta il fondo cassa iniziale (le monete e banconote per il resto).</p>
      <label className="flex items-center justify-between gap-3">
        <span className="font-semibold">Fondo iniziale</span>
        <input
          inputMode="decimal"
          value={float}
          onChange={(e) => setFloat(e.target.value)}
          placeholder="0,00"
          aria-label="Fondo iniziale"
          className="min-h-12 w-40 rounded-control border-2 border-border px-3 text-right text-lg font-bold tabular-nums"
        />
      </label>
      {error && <p role="alert" className="font-semibold text-danger">{error}</p>}
      <Button
        size="L"
        block
        disabled={value === null}
        onClick={async () => {
          const r = await send("day.open", { dayId: uuid(), openingFloat: value ?? 0 });
          setError(r.ok ? null : r.error.message);
        }}
      >
        Apri cassa con {formatEuro(value ?? cents(0))}
      </Button>
    </section>
  );
}
