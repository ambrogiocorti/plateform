import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { HubClient } from "./client.js";
import { applyEvents } from "./state.js";
import type { CommandOutcome, HubEvent, HubSnapshot } from "./types.js";

export interface HubContextValue {
  user: { id: string; name: string; roles: string[] };
  snapshot: HubSnapshot | null;
  connected: boolean;
  send: (type: string, payload: Record<string, unknown>, expectedVersion?: number, idempotencyKey?: string) => Promise<CommandOutcome>;
  logout: () => void;
}

const HubContext = createContext<HubContextValue | null>(null);

export function useHub(): HubContextValue {
  const ctx = useContext(HubContext);
  if (!ctx) throw new Error("useHub outside HubProvider");
  return ctx;
}

/**
 * Keeps the local cache in sync with the hub: snapshot on (re)connection,
 * then confirmed events over WebSocket. Reconnects with backoff.
 */
export function HubProvider({
  user,
  onLogout,
  children,
}: {
  user: HubContextValue["user"];
  onLogout: () => void;
  children: ReactNode;
}) {
  const client = useMemo(() => new HubClient(), []);
  const [snapshot, setSnapshot] = useState<HubSnapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const stateRef = useRef<HubSnapshot | null>(null);

  const reload = useCallback(async () => {
    const snap = await client.snapshot();
    stateRef.current = snap;
    setSnapshot(snap);
  }, [client]);

  const apply = useCallback(
    (events: HubEvent[]) => {
      const current = stateRef.current;
      if (!current) return;
      const { state, gap } = applyEvents(current, events);
      if (gap) {
        void reload();
        return;
      }
      stateRef.current = state;
      setSnapshot(state);
      // Cash figures of the day are aggregates computed by the hub: refresh them.
      if (events.some((e) => /^(payment|counter|day)\./.test(e.type))) void reload();
    },
    [reload],
  );

  useEffect(() => {
    let socket: WebSocket | null = null;
    let stopped = false;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const connect = () => {
      socket = new WebSocket(client.socketUrl());
      socket.onopen = () => {
        socket?.send(client.socketAuth());
        retry = 0;
        setConnected(true);
        reload().catch(() => setConnected(false));
      };
      socket.onmessage = (msg) => {
        const data = JSON.parse(String(msg.data)) as { type: string; events?: HubEvent[] };
        if (data.type === "events" && data.events) apply(data.events);
      };
      socket.onclose = (ev) => {
        setConnected(false);
        if (stopped) return;
        // Sessione o dispositivo non più validi: si torna alla scelta dell'operatore.
        if (ev.code === 4401) {
          onLogout();
          return;
        }
        retry += 1;
        timer = setTimeout(connect, Math.min(1000 * 2 ** (retry - 1), 10_000));
      };
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      socket?.close();
    };
  }, [client, reload, apply, onLogout]);

  const send = useCallback<HubContextValue["send"]>(
    async (type, payload, expectedVersion, idempotencyKey) => {
      const outcome = await client.send(type, payload, expectedVersion, idempotencyKey);
      if (outcome.ok) apply(outcome.events);
      return outcome;
    },
    [client, apply],
  );

  const value = useMemo(() => ({ user, snapshot, connected, send, logout: onLogout }), [user, snapshot, connected, send, onLogout]);
  return <HubContext.Provider value={value}>{children}</HubContext.Provider>;
}
