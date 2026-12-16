import { formatEuro, cents } from "@plateform/domain";
import { Button, Chip } from "@plateform/ui";
import { useState } from "react";
import { useHub } from "../../hub/HubProvider.js";
import { uuid } from "../../hub/ids.js";
import { PageHeader } from "../../layout/PageHeader.js";
import { go, useRoute } from "../../lib/route.js";
import { parseEuro } from "../../lib/money.js";
import { BillPay } from "./BillPay.js";
import { BillsToCollect } from "./BillsToCollect.js";
import { Counter } from "./Counter.js";
import { DayClose, DayCloseSummary, type ClosedSummary } from "./DayClose.js";

/** Cash desk for PC/tablet: counter sales, bills to collect, evening close. */
export function CashDesk() {
  const { snapshot, user } = useHub();
  const [, tab = "banco", id] = useRoute();
  const day = snapshot?.day ?? null;
  const [lastClose, setLastClose] = useState<ClosedSummary | null>(null);

  return (
    <div className="flex min-h-dvh flex-col md:min-h-0">
      <PageHeader
        title="Cassa"
        subtitle={day ? `Incassato oggi ${formatEuro(cents(day.total))} · ${user.name}` : user.name}
        tabs={
          day ? (
            <>
              <Chip selected={tab === "banco"} onClick={() => go("cassa/banco")}>Banco</Chip>
              <Chip selected={tab === "conti" || tab === "conto"} onClick={() => go("cassa/conti")}>Conti da incassare</Chip>
              <Chip selected={tab === "chiusura"} onClick={() => go("cassa/chiusura")}>Chiusura serata</Chip>
            </>
          ) : undefined
        }
      />
      <main className="flex-1 p-3 md:px-6 md:py-4">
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
