import { deviceToken, storedSession } from "./storage.js";

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export function authHeaders(): Record<string, string> {
  const h: Record<string, string> = { "content-type": "application/json" };
  const d = deviceToken.get();
  if (d) h["x-plateform-device"] = d;
  const s = storedSession.get();
  if (s) h.authorization = `Bearer ${s.token}`;
  return h;
}

/** Chiamata JSON all'hub sulla stessa origine; errori tipizzati con messaggio in italiano. */
export async function hubFetch<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers: authHeaders(),
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    });
  } catch {
    throw new ApiError("HUB_UNREACHABLE", "Hub non raggiungibile: controlla di essere sulla rete Plateform.", 0);
  }
  const json = (await res.json().catch(() => ({}))) as { error?: { code: string; message: string; details?: Record<string, unknown> } };
  if (!res.ok) {
    throw new ApiError(json.error?.code ?? String(res.status), json.error?.message ?? "Errore dell'hub.", res.status, json.error?.details ?? {});
  }
  return json as T;
}

export interface AuthState {
  device: { id: string; name: string; kind: string } | null;
  setupRequired: boolean;
  onlineLogin: boolean;
  devAuth: boolean;
  venueName: string | null;
}

export interface Operator {
  id: string;
  name: string;
  roles: string[];
  pin: boolean;
  onlineRecent: boolean;
}

export interface LoginResult {
  ok: true;
  token: string;
  user: { id: string; name: string; roles: string[] };
  session: { method: "ONLINE" | "PIN" | "DEV"; expiresAt: string };
}

export const authApi = {
  state: () => hubFetch<AuthState>("/api/auth/state"),
  pair: (code: string, name: string, kind: string) =>
    hubFetch<{ ok: true; token: string; device: { id: string; name: string } }>("/api/auth/pair", { body: { code, name, kind } }),
  devPair: () => hubFetch<{ ok: true; token: string }>("/api/dev/pair", { body: {} }),
  operators: () => hubFetch<{ ok: true; operators: Operator[] }>("/api/auth/operators").then((r) => r.operators),
  online: (accessToken: string) => hubFetch<LoginResult>("/api/auth/online", { body: { accessToken } }),
  pin: (userId: string, pin: string) => hubFetch<LoginResult>("/api/auth/pin", { body: { userId, pin } }),
  dev: (userId: string) => hubFetch<LoginResult>("/api/auth/dev", { body: { userId } }),
  me: () => hubFetch<{ ok: true; user: LoginResult["user"] }>("/api/auth/me"),
  logout: () => hubFetch<{ ok: true }>("/api/auth/logout", { body: {} }),
  setPin: (pin: string) => hubFetch<{ ok: true }>("/api/auth/pin/set", { body: { pin } }),
  pairingCode: () => hubFetch<{ ok: true; code: string; expiresAt: string }>("/api/devices/pairing-code", { body: {} }),
  devices: () =>
    hubFetch<{ ok: true; devices: { id: string; name: string; kind: string; pairedAt: string; revokedAt: string | null }[] }>("/api/devices").then(
      (r) => r.devices,
    ),
  revoke: (id: string) => hubFetch<{ ok: true }>(`/api/devices/${id}/revoke`, { body: {} }),
};
