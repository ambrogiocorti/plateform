import { authHeaders } from "../auth/api.js";
import { deviceToken, storedSession } from "../auth/storage.js";
import { deviceId, uuid } from "./ids.js";
import type { CommandOutcome, HubSnapshot } from "./types.js";

export class HubError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Talks to the venue hub on the same origin. Every command gets a fresh id and
 * an idempotency key: a retry after a network error reuses the same key, so
 * the hub executes it at most once.
 */
export class HubClient {
  constructor(private readonly base = "") {}

  private headers(): Record<string, string> {
    return authHeaders();
  }

  async snapshot(): Promise<HubSnapshot> {
    const res = await fetch(`${this.base}/api/snapshot`, { headers: this.headers() });
    if (!res.ok) throw new HubError(String(res.status), "Impossibile leggere lo stato dall'hub.");
    return (await res.json()) as HubSnapshot;
  }

  async send(
    type: string,
    payload: Record<string, unknown>,
    expectedVersion?: number,
    idempotencyKey?: string,
  ): Promise<CommandOutcome> {
    const commandId = uuid();
    const body = JSON.stringify({
      commandId,
      idempotencyKey: `${deviceId()}:${idempotencyKey ?? commandId}`,
      deviceId: deviceId(),
      issuedAt: new Date().toISOString(),
      type,
      payload,
      ...(expectedVersion === undefined ? {} : { expectedVersion }),
    });
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(`${this.base}/api/commands`, { method: "POST", headers: this.headers(), body });
        const json = (await res.json()) as CommandOutcome & { error?: { code: string; message: string } };
        if (res.ok) return json;
        return { ok: false, error: json.error ?? { code: String(res.status), message: "Errore dell'hub." } };
      } catch (e) {
        lastError = e; // network error: retry with the same idempotency key
        await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
      }
    }
    return {
      ok: false,
      error: { code: "HUB_UNREACHABLE", message: `Hub non raggiungibile: riprova. (${String(lastError)})` },
    };
  }

  socketUrl(): string {
    const url = new URL(`${this.base || window.location.origin}/ws`);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    return url.toString();
  }

  /** Primo messaggio sul WebSocket: identità del dispositivo e sessione. */
  socketAuth(): string {
    return JSON.stringify({ type: "auth", device: deviceToken.get(), session: storedSession.get()?.token });
  }
}

