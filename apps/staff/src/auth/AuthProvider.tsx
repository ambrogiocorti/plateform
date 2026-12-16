import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { authApi, type AuthState, type LoginResult } from "./api.js";
import { go } from "../lib/route.js";
import { deviceToken, storedSession, type StoredSession } from "./storage.js";

export interface AuthContextValue {
  state: AuthState;
  session: StoredSession;
  /** Torna alla scelta dell'operatore (cambio turno, telefono passato a un collega). */
  switchOperator: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth fuori da AuthProvider");
  return ctx;
}

export interface AuthGateRender {
  /** Stato dell'hub per questo dispositivo, o null mentre carica. */
  state: AuthState | null;
  error: Error | null;
  retry: () => void;
  onPaired: (token: string) => void;
  onLoggedIn: (r: LoginResult) => void;
}

/**
 * Sequenza d'accesso (prompt §3.5, §5.2):
 * dispositivo associato → operatore (login online o PIN) → app.
 */
export function AuthProvider({ gate, children }: { gate: (g: AuthGateRender) => ReactNode; children: ReactNode }) {
  const qc = useQueryClient();
  const [session, setSession] = useState<StoredSession | null>(() => storedSession.get());
  const stateQuery = useQuery({ queryKey: ["auth-state"], queryFn: authApi.state, retry: 1 });
  const state = stateQuery.data ?? null;

  const onPaired = useCallback(
    (token: string) => {
      deviceToken.set(token);
      void qc.invalidateQueries({ queryKey: ["auth-state"] });
    },
    [qc],
  );
  const onLoggedIn = useCallback((r: LoginResult) => {
    const s: StoredSession = { token: r.token, user: r.user, method: r.session.method };
    storedSession.set(s);
    setSession(s);
    // Ogni operatore parte dalla propria pagina iniziale, non da quella di chi c'era prima.
    go("");
  }, []);
  const switchOperator = useCallback(async () => {
    await authApi.logout().catch(() => undefined);
    storedSession.clear();
    setSession(null);
    void qc.invalidateQueries({ queryKey: ["operators"] });
  }, [qc]);

  // Una sessione salvata ma rifiutata dall'hub (scaduta, dispositivo revocato) si scarta.
  const me = useQuery({
    queryKey: ["me", session?.token],
    queryFn: authApi.me,
    enabled: !!session && !!state?.device,
    retry: false,
    staleTime: 60_000,
  });
  useEffect(() => {
    if (me.isError) {
      storedSession.clear();
      setSession(null);
    }
  }, [me.isError]);

  const value = useMemo(
    () => (state && session ? { state, session, switchOperator } : null),
    [state, session, switchOperator],
  );

  if (!state?.device || !session || !value || me.isPending) {
    return <>{gate({ state, error: stateQuery.error, retry: () => void stateQuery.refetch(), onPaired, onLoggedIn })}</>;
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
