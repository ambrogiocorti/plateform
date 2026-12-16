import { Button, PinPad } from "@plateform/ui";
import { CheckCircle2, Moon, Sun } from "lucide-react";
import { useState } from "react";
import { ApiError, authApi } from "../auth/api.js";
import { roleLabel } from "../auth/AccessScreen.js";
import { useAuth } from "../auth/AuthProvider.js";
import { useTheme } from "../lib/theme.js";
import { Shell } from "./Shell.js";

function SetPin() {
  const { session } = useAuth();
  const [first, setFirst] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (session.method === "PIN") {
    return <p className="text-[15px] text-muted">Per cambiare il PIN entra con email e password.</p>;
  }
  async function submit(v: string) {
    if (first === null) {
      setFirst(v);
      setValue("");
      setMsg(null);
      return;
    }
    if (v !== first) {
      setFirst(null);
      setValue("");
      setMsg({ ok: false, text: "I due PIN non coincidono. Ricomincia." });
      return;
    }
    try {
      await authApi.setPin(v);
      setMsg({ ok: true, text: "PIN salvato. Per 24 ore dall'ultimo accesso online puoi entrare con il PIN." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? e.message : "PIN non salvato." });
    }
    setFirst(null);
    setValue("");
  }
  return (
    <div className="grid max-w-sm gap-3">
      <p className="text-[15px] font-semibold">{first === null ? "Scegli un PIN da 4 a 6 cifre" : "Ripeti il PIN"}</p>
      <PinPad value={value} onChange={setValue} onSubmit={(v) => void submit(v)} label="Nuovo PIN" />
      {msg && (
        <p role="alert" className={msg.ok ? "flex items-center gap-2 font-semibold text-success" : "font-semibold text-danger"}>
          {msg.ok && <CheckCircle2 size={18} aria-hidden />} {msg.text}
        </p>
      )}
    </div>
  );
}

export function Profile() {
  const { session, switchOperator } = useAuth();
  const [theme, setTheme] = useTheme();
  return (
    <Shell title="Il mio profilo" subtitle={`${session.user.name} · ${roleLabel(session.user.roles)}`}>
      <div className="grid max-w-4xl gap-6 lg:grid-cols-2">
        <section className="grid content-start gap-3 rounded-control border-2 border-border bg-surface p-4">
          <h2 className="text-[18px] font-extrabold tracking-wide uppercase">PIN</h2>
          <SetPin />
        </section>
        <section className="grid content-start gap-3 rounded-control border-2 border-border bg-surface p-4">
          <h2 className="text-[18px] font-extrabold tracking-wide uppercase">Aspetto</h2>
          <div className="grid grid-cols-2 gap-2">
            <Button variant={theme === "light" ? "primary" : "secondary"} icon={<Sun size={18} aria-hidden />} onClick={() => setTheme("light")}>
              Chiaro
            </Button>
            <Button variant={theme === "dark" ? "primary" : "secondary"} icon={<Moon size={18} aria-hidden />} onClick={() => setTheme("dark")}>
              Scuro
            </Button>
          </div>
          <p className="text-[13px] text-muted">La cucina usa sempre il tema scuro.</p>
          <Button variant="secondary" onClick={() => void switchOperator()}>
            Cambia operatore
          </Button>
        </section>
      </div>
    </Shell>
  );
}
