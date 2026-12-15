import { Button } from "@plateform/ui";
import { useEffect, useState } from "react";
import { listDevUsers } from "../hub/client.js";

export interface DevUser {
  id: string;
  name: string;
  roles: string[];
}

/**
 * DEVELOPMENT ONLY "who are you?" screen. Replaced by Supabase login + PIN
 * before any real use.
 */
export function DevLogin({ onPick }: { onPick: (u: DevUser) => void }) {
  const [users, setUsers] = useState<DevUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    listDevUsers()
      .then(setUsers)
      .catch(() => setError("Hub non raggiungibile. Controlla di essere sulla rete Plateform."));
  }, []);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-[26px] font-extrabold">Plateform</h1>
      <p className="rounded-control bg-warning/10 p-3 text-[13px] font-semibold text-warning">
        Accesso di prova: scegli chi sei. Il login con password e PIN arriva nei prossimi passi.
      </p>
      {error && <p role="alert" className="font-semibold text-danger">{error}</p>}
      {!users && !error && <p className="text-muted">Caricamento…</p>}
      <div className="grid gap-2">
        {users?.map((u) => (
          <Button key={u.id} variant="secondary" size="L" block onClick={() => onPick(u)}>
            {u.name}
          </Button>
        ))}
      </div>
    </main>
  );
}
