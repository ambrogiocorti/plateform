import { Button, EmptyState, StatusBadge } from "@plateform/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MonitorSmartphone, Plus } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { ApiError, authApi } from "../../auth/api.js";
import { useAuth } from "../../auth/AuthProvider.js";
import { go } from "../../lib/route.js";
import { Shell } from "../Shell.js";

const KIND: Record<string, string> = { PHONE: "Telefono", TABLET: "Tablet", PC: "PC", PRINT_AGENT: "Agente di stampa" };

function PairingCode() {
  const [code, setCode] = useState<{ code: string; expiresAt: string } | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!code) return;
    const tick = () => setLeft(Math.max(0, Math.round((Date.parse(code.expiresAt) - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    // Il QR porta solo l'indirizzo dell'hub e il codice monouso: nessun segreto.
    void QRCode.toDataURL(`${window.location.origin}/?codice=${code.code}`, { margin: 1, width: 220 }).then(setQr);
    return () => clearInterval(t);
  }, [code]);

  async function create() {
    setError(null);
    try {
      setCode(await authApi.pairingCode());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Impossibile creare il codice.");
    }
  }

  return (
    <section className="grid gap-3 rounded-control border-2 border-border bg-surface p-4">
      <h2 className="text-[18px] font-extrabold tracking-wide uppercase">Associa un dispositivo</h2>
      {code && left > 0 ? (
        <div className="flex flex-wrap items-center gap-5">
          {qr && <img src={qr} alt={`QR con il codice ${code.code}`} className="size-[200px] rounded-control border-2 border-border" />}
          <div className="grid gap-1">
            <p className="text-[15px] text-muted">Dal telefono del cameriere inquadra il QR, oppure apri Plateform e scrivi:</p>
            <p className="font-mono text-[44px] leading-none font-extrabold tracking-[0.15em]" aria-live="polite">
              {code.code}
            </p>
            <p className="text-[13px] text-muted tabular-nums">
              Valido ancora {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} · si usa una volta sola
            </p>
          </div>
        </div>
      ) : (
        <p className="text-[15px] text-muted">Genera un codice valido 10 minuti. Ogni telefono o PC si associa una volta sola.</p>
      )}
      {error && <p role="alert" className="font-semibold text-danger">{error}</p>}
      <div>
        <Button icon={<Plus size={20} aria-hidden />} onClick={() => void create()}>
          {code && left > 0 ? "Nuovo codice" : "Genera codice"}
        </Button>
      </div>
    </section>
  );
}

export function Devices() {
  const { state } = useAuth();
  const qc = useQueryClient();
  const devices = useQuery({ queryKey: ["devices"], queryFn: authApi.devices });
  const revoke = useMutation({
    mutationFn: authApi.revoke,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["devices"] }),
  });
  const active = (devices.data ?? []).filter((d) => !d.revokedAt);
  const revoked = (devices.data ?? []).filter((d) => d.revokedAt);
  return (
    <Shell title="Dispositivi" subtitle="Telefoni, tablet e PC che possono usare l'hub" onBack={() => go("gestione")}>
      <div className="grid max-w-4xl gap-5">
        <PairingCode />
        <section className="grid gap-2">
          <h2 className="text-[18px] font-extrabold tracking-wide uppercase">Associati ({active.length})</h2>
          {devices.isPending && <p className="text-muted">Caricamento…</p>}
          {active.length === 0 && !devices.isPending && (
            <EmptyState icon={<MonitorSmartphone size={32} aria-hidden />} title="Nessun dispositivo">
              Genera un codice per associare il primo.
            </EmptyState>
          )}
          <ul className="grid gap-2">
            {active.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 rounded-control border-2 border-border bg-surface p-3">
                <div className="min-w-0 flex-1">
                  <p className="font-bold">
                    {d.name} {d.id === state.device?.id && <StatusBadge tone="info">Questo</StatusBadge>}
                  </p>
                  <p className="text-[13px] text-muted">
                    {KIND[d.kind] ?? d.kind} · associato il {new Date(d.pairedAt).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}
                  </p>
                </div>
                {d.id !== state.device?.id && (
                  <Button variant="secondary" className="text-danger" disabled={revoke.isPending} onClick={() => revoke.mutate(d.id)}>
                    Revoca
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {revoked.length > 0 && <p className="text-[13px] text-muted">{revoked.length} dispositivi revocati non possono più accedere.</p>}
        </section>
      </div>
    </Shell>
  );
}
