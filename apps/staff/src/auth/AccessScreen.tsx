import { zodResolver } from "@hookform/resolvers/zod";
import { Button, Logo, PinPad, TextField } from "@plateform/ui";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, KeyRound, Mail, ServerOff, ShieldCheck, Smartphone } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ApiError, authApi, type Operator } from "./api.js";
import type { AuthGateRender } from "./AuthProvider.js";
import { supabase } from "./supabase.js";

const ROLE_LABEL: Record<string, string> = {
  SUPER_ADMIN: "Super admin",
  ADMIN: "Admin di sede",
  KITCHEN_ADMIN: "Capo cucina",
  KITCHEN: "Cucina",
  PASS: "Pass",
  WAITER: "Cameriere",
  RUNNER: "Runner",
  HOST: "Accoglienza",
  CASHIER: "Cassa",
};
export const roleLabel = (roles: string[]) => roles.map((r) => ROLE_LABEL[r] ?? r).join(", ");

/** Pagina d'accesso: pannello blu notte a sinistra (tablet/PC), modulo a destra. */
function Frame({ title, subtitle, children, devAuth, onBack }: { title: string; subtitle?: string | undefined; children: ReactNode; devAuth?: boolean; onBack?: (() => void) | undefined }) {
  return (
    <div className="flex min-h-dvh bg-bg">
      <aside className="hidden w-[380px] shrink-0 flex-col justify-between bg-nav p-10 text-on-nav lg:flex">
        <Logo size={40} />
        <div className="grid gap-3">
          <p className="text-[28px] leading-tight font-extrabold">Sala, cucina e cassa sulla stessa rete, anche senza Internet.</p>
          <p className="text-[15px] text-[#9FB0CC]">L'hub di sede tiene ordini e pagamenti al sicuro; il cloud riceve tutto quando la rete torna.</p>
        </div>
        <p className="text-[13px] text-[#9FB0CC]">Plateform</p>
      </aside>
      <main className="flex flex-1 flex-col">
        {devAuth && (
          <p className="bg-warning px-4 py-2 text-center text-[13px] font-bold text-on-primary">
            AMBIENTE DI PROVA · accesso senza password attivo
          </p>
        )}
        <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center gap-6 px-5 py-8">
          <div className="lg:hidden">
            <Logo tone="light" />
          </div>
          <div className="grid gap-1">
            {onBack && (
              <button type="button" onClick={onBack} className="-ml-2 mb-1 inline-flex min-h-12 w-fit items-center gap-1 rounded-control px-2 font-semibold text-primary">
                <ChevronLeft size={20} aria-hidden /> Indietro
              </button>
            )}
            <h1 className="text-[26px] leading-tight font-extrabold">{title}</h1>
            {subtitle && <p className="text-[15px] text-muted">{subtitle}</p>}
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}

function ErrorLine({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-control border-2 border-danger/40 bg-danger/10 p-3 text-[15px] font-semibold text-danger">
      {error}
    </p>
  );
}

// --------------------------------------------------------------- associazione

const PairForm = z.object({
  code: z.string().regex(/^\d{6,8}$/, "Il codice ha 6 cifre (8 al primo avvio)."),
  name: z.string().trim().min(1, "Dai un nome al dispositivo.").max(80),
  kind: z.enum(["PHONE", "TABLET", "PC"]),
});

function PairScreen({ g }: { g: AuthGateRender }) {
  const [error, setError] = useState<string | null>(null);
  const form = useForm<z.infer<typeof PairForm>>({
    resolver: zodResolver(PairForm),
    defaultValues: { code: new URLSearchParams(window.location.search).get("codice") ?? "", name: "", kind: /Mobi|Android/i.test(navigator.userAgent) ? "PHONE" : "PC" },
  });
  const kind = form.watch("kind");
  const submit = form.handleSubmit(async (v) => {
    setError(null);
    try {
      const r = await authApi.pair(v.code, v.name, v.kind);
      g.onPaired(r.token);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Associazione non riuscita.");
    }
  });
  return (
    <Frame
      devAuth={g.state?.devAuth ?? false}
      title="Associa questo dispositivo"
      subtitle={
        g.state?.setupRequired
          ? "Primo avvio: usa il codice di 8 cifre mostrato dall'hub al termine dell'installazione."
          : "Chiedi all'admin il codice di 6 cifre (Gestione → Dispositivi). Si fa una volta sola."
      }
    >
      <form onSubmit={submit} className="grid gap-4" noValidate>
        <TextField label="Codice" inputMode="numeric" autoComplete="one-time-code" autoFocus {...form.register("code")} error={form.formState.errors.code?.message} />
        <TextField label="Nome del dispositivo" placeholder="Es. Telefono Giulia, Cassa 1" {...form.register("name")} error={form.formState.errors.name?.message} />
        <fieldset className="grid gap-1.5">
          <legend className="mb-1.5 text-sm font-bold">Tipo</legend>
          <div className="grid grid-cols-3 gap-2">
            {(["PHONE", "TABLET", "PC"] as const).map((k) => (
              <label
                key={k}
                className={`grid min-h-13 cursor-pointer place-items-center rounded-control border-2 text-[15px] font-bold has-focus-visible:outline-3 has-focus-visible:outline-primary ${kind === k ? "border-primary bg-primary-soft text-primary" : "border-border bg-surface"}`}
              >
                <input type="radio" value={k} className="sr-only" {...form.register("kind")} />
                {k === "PHONE" ? "Telefono" : k === "TABLET" ? "Tablet" : "PC"}
              </label>
            ))}
          </div>
        </fieldset>
        <ErrorLine error={error} />
        <Button type="submit" size="L" block disabled={form.formState.isSubmitting} icon={<Smartphone size={20} aria-hidden />}>
          Associa
        </Button>
        {g.state?.devAuth && (
          <Button variant="ghost" onClick={() => void authApi.devPair().then((r) => g.onPaired(r.token))}>
            Associa senza codice (solo prova)
          </Button>
        )}
      </form>
    </Frame>
  );
}

// ------------------------------------------------------------- login online

const LoginForm = z.object({
  email: z.string().trim().email("Inserisci un'email valida."),
  password: z.string().min(1, "Inserisci la password."),
});

type OnlineStep = { kind: "credentials" } | { kind: "mfa-verify"; factorId: string } | { kind: "mfa-enroll"; factorId: string; qr: string; secret: string };

function OnlineLogin({ g, onBack }: { g: AuthGateRender; onBack: () => void }) {
  const [step, setStep] = useState<OnlineStep>({ kind: "credentials" });
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const form = useForm<z.infer<typeof LoginForm>>({ resolver: zodResolver(LoginForm), defaultValues: { email: "", password: "" } });

  async function finish() {
    const { data } = await (await supabase()).auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Sessione assente.");
    try {
      g.onLoggedIn(await authApi.online(token));
    } catch (e) {
      if (e instanceof ApiError && e.code === "MFA_REQUIRED") return startMfa();
      throw e;
    }
  }

  async function startMfa() {
    const sb = await supabase();
    const { data: factors } = await sb.auth.mfa.listFactors();
    const totp = factors?.totp.find((f) => f.status === "verified");
    if (totp) return setStep({ kind: "mfa-verify", factorId: totp.id });
    const { data, error: e } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Plateform" });
    if (e || !data) throw new Error("Impossibile attivare la verifica in due passaggi.");
    setStep({ kind: "mfa-enroll", factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  }

  const submit = form.handleSubmit(async (v) => {
    setError(null);
    try {
      const { error: e } = await (await supabase()).auth.signInWithPassword({ email: v.email, password: v.password });
      if (e) {
        setError(e.message.includes("Invalid") ? "Email o password non corrette." : `Accesso non riuscito: ${e.message}`);
        return;
      }
      await finish();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : navigator.onLine ? "Accesso non riuscito. Riprova." : "Serve Internet per il login con password. Senza rete usa il PIN.");
    }
  });

  async function verify() {
    if (step.kind === "credentials") return;
    setError(null);
    const { error: e } = await (await supabase()).auth.mfa.challengeAndVerify({ factorId: step.factorId, code });
    if (e) {
      setError("Codice non valido. Controlla l'app di autenticazione e riprova.");
      return;
    }
    try {
      await finish();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Accesso non riuscito.");
    }
  }

  if (step.kind !== "credentials") {
    return (
      <Frame devAuth={g.state?.devAuth ?? false} title="Verifica in due passaggi" subtitle="Per gli admin è obbligatoria: protegge incassi, utenti e configurazione." onBack={onBack}>
        {step.kind === "mfa-enroll" && (
          <div className="grid justify-items-center gap-3 rounded-control border-2 border-border bg-surface p-4">
            <p className="text-[15px]">Inquadra il codice con un'app di autenticazione (Google Authenticator, Microsoft Authenticator…).</p>
            <img src={step.qr} alt="Codice QR per l'app di autenticazione" className="size-48" />
            <p className="text-[13px] text-muted">
              Oppure inserisci a mano: <code className="font-mono font-bold text-text">{step.secret}</code>
            </p>
          </div>
        )}
        <TextField label="Codice a 6 cifre" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} autoFocus />
        <ErrorLine error={error} />
        <Button size="L" block onClick={() => void verify()} disabled={code.length !== 6} icon={<ShieldCheck size={20} aria-hidden />}>
          Verifica ed entra
        </Button>
      </Frame>
    );
  }

  return (
    <Frame devAuth={g.state?.devAuth ?? false} title="Accedi" subtitle={g.state?.venueName ?? undefined} onBack={onBack}>
      <form onSubmit={submit} className="grid gap-4" noValidate>
        <TextField label="Email" type="email" autoComplete="username" autoFocus {...form.register("email")} error={form.formState.errors.email?.message} />
        <TextField label="Password" type="password" autoComplete="current-password" {...form.register("password")} error={form.formState.errors.password?.message} />
        <ErrorLine error={error} />
        <Button type="submit" size="L" block disabled={form.formState.isSubmitting} icon={<Mail size={20} aria-hidden />}>
          {form.formState.isSubmitting ? "Accesso…" : "Entra"}
        </Button>
        <p className="text-[13px] text-muted">Password dimenticata? Chiedi all'admin di sede di reimpostarla.</p>
      </form>
    </Frame>
  );
}

// ----------------------------------------------------- scelta operatore e PIN

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter((w) => /^[\p{L}]/u.test(w))
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
}

function PinScreen({ op, g, onBack }: { op: Operator; g: AuthGateRender; onBack: () => void }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(value: string) {
    setBusy(true);
    setError(null);
    try {
      g.onLoggedIn(await authApi.pin(op.id, value));
    } catch (e) {
      setPin("");
      setError(e instanceof ApiError ? e.message : "Accesso non riuscito.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Frame devAuth={g.state?.devAuth ?? false} title={op.name} subtitle={`${roleLabel(op.roles)} · inserisci il tuo PIN`} onBack={onBack}>
      <PinPad value={pin} onChange={setPin} onSubmit={(v) => void submit(v)} disabled={busy} />
      <ErrorLine error={error} />
    </Frame>
  );
}

function OperatorPicker({ g }: { g: AuthGateRender }) {
  const [mode, setMode] = useState<{ kind: "list" } | { kind: "pin"; op: Operator } | { kind: "online" }>({ kind: "list" });
  const ops = useQuery({ queryKey: ["operators"], queryFn: authApi.operators, refetchInterval: 30_000 });
  const [devError, setDevError] = useState<string | null>(null);

  if (mode.kind === "online") return <OnlineLogin g={g} onBack={() => setMode({ kind: "list" })} />;
  if (mode.kind === "pin") return <PinScreen op={mode.op} g={g} onBack={() => setMode({ kind: "list" })} />;

  const devAuth = g.state?.devAuth ?? false;
  const withPin = (ops.data ?? []).filter((o) => o.pin && o.onlineRecent);
  return (
    <Frame devAuth={devAuth} title="Chi sta lavorando?" subtitle={g.state?.device ? `${g.state.venueName ?? "Sede"} · ${g.state.device.name}` : undefined}>
      {withPin.length > 0 && (
        <div className="grid gap-2">
          <h2 className="text-[13px] font-extrabold tracking-wider text-muted uppercase">Entra con il PIN</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {withPin.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => setMode({ kind: "pin", op: o })}
                className="grid min-h-24 justify-items-center gap-1.5 rounded-control border-2 border-border bg-surface p-3 text-center hover:border-primary focus-visible:outline-3 focus-visible:outline-primary"
              >
                <span className="grid size-10 place-items-center rounded-full bg-primary-soft text-[15px] font-extrabold text-primary">{initials(o.name)}</span>
                <span className="text-[15px] leading-tight font-bold">{o.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {g.state?.onlineLogin && (
        <Button size="L" variant={withPin.length ? "secondary" : "primary"} block icon={<KeyRound size={20} aria-hidden />} onClick={() => setMode({ kind: "online" })}>
          Accedi con email e password
        </Button>
      )}
      {withPin.length === 0 && (
        <p className="text-[13px] text-muted">Il PIN si attiva dopo il primo accesso con email e password e vale 24 ore dall'ultimo accesso online.</p>
      )}
      {devAuth && (
        <div className="grid gap-2 rounded-control border-2 border-dashed border-warning/60 p-3">
          <h2 className="text-[13px] font-extrabold tracking-wider text-warning uppercase">Prova senza password</h2>
          <div className="grid grid-cols-2 gap-2">
            {(ops.data ?? []).map((o) => (
              <Button
                key={o.id}
                variant="secondary"
                onClick={() =>
                  void authApi
                    .dev(o.id)
                    .then(g.onLoggedIn)
                    .catch((e: unknown) => setDevError(e instanceof Error ? e.message : "Errore"))
                }
              >
                {o.name}
              </Button>
            ))}
          </div>
          <ErrorLine error={devError} />
        </div>
      )}
    </Frame>
  );
}

/** Tutto ciò che si vede prima di entrare nell'app. */
export function AccessScreen({ g }: { g: AuthGateRender }) {
  if (!g.state && g.error) {
    return (
      <Frame title="Hub non raggiungibile" subtitle="Il dispositivo non vede l'hub di sede.">
        <div className="grid gap-3 rounded-control border-2 border-border bg-surface p-4 text-[15px]">
          <ServerOff size={28} className="text-danger" aria-hidden />
          <p>Controlla di essere connesso al Wi-Fi Plateform (non alla rete ospiti) e che l'hub sia acceso.</p>
        </div>
        <Button size="L" block onClick={g.retry}>
          Riprova
        </Button>
      </Frame>
    );
  }
  if (!g.state) {
    return (
      <div className="grid min-h-dvh place-items-center bg-bg" role="status">
        <Logo tone="light" />
        <span className="sr-only">Caricamento…</span>
      </div>
    );
  }
  if (!g.state.device) return <PairScreen g={g} />;
  return <OperatorPicker g={g} />;
}
