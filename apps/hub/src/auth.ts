import { createHash, randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import type { Actor } from "@plateform/domain";
import { decodeJwt, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from "jose";
import type { Db } from "./db.js";

/**
 * Accesso all'hub (prompt v2 §3.5, §5.2):
 *  - ogni richiesta porta l'identità del dispositivo associato + una sessione utente;
 *  - la sessione nasce da un login online (token di Supabase Auth verificato qui)
 *    oppure, per chi ha fatto login online nelle ultime 24 ore, dal PIN;
 *  - PIN 4–6 cifre con blocco progressivo; admin solo con MFA (aal2).
 * Nessun segreto amministrativo arriva al browser: l'hub conserva solo hash.
 */

export const PIN_ONLINE_WINDOW_MS = 24 * 60 * 60 * 1000;
export const SESSION_TTL_MS = 16 * 60 * 60 * 1000;
export const PAIRING_TTL_MS = 10 * 60 * 1000;
const PIN_FREE_ATTEMPTS = 3;
const PIN_MAX_LOCK_MS = 15 * 60 * 1000;

export interface AuthUser {
  readonly id: string;
  readonly name: string;
  readonly roles: Actor["roles"];
}

export type AuthErrorCode =
  | "UNAUTHENTICATED"
  | "DEVICE_NOT_PAIRED"
  | "INVALID_CODE"
  | "INVALID_TOKEN"
  | "UNKNOWN_USER"
  | "MFA_REQUIRED"
  | "PIN_NOT_SET"
  | "PIN_LOCKED"
  | "PIN_WRONG"
  | "ONLINE_LOGIN_EXPIRED"
  | "INVALID_ARGUMENT"
  | "FORBIDDEN";

export class AuthError extends Error {
  constructor(
    readonly code: AuthErrorCode,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export interface Device {
  readonly id: string;
  readonly name: string;
  readonly kind: "PHONE" | "TABLET" | "PC" | "PRINT_AGENT";
  readonly pairedAt: string;
  readonly revokedAt: string | null;
}

export interface Session {
  readonly userId: string;
  readonly deviceId: string;
  readonly method: "ONLINE" | "PIN" | "DEV";
  readonly expiresAt: string;
}

export interface TokenVerifier {
  (token: string): Promise<JWTPayload>;
}

/**
 * Verifica i token di Supabase Auth.
 *  - `jwks`/`jwtSecret`: verifica locale della firma (chiavi asimmetriche o segreto legacy);
 *  - altrimenti chiede a Supabase (`/auth/v1/user`) se il token è valido: il login online
 *    richiede comunque Internet, e così l'hub non conserva segreti.
 */
export function supabaseVerifier(opts: {
  supabaseUrl: string;
  publishableKey?: string;
  jwtSecret?: string;
  jwks?: JWTVerifyGetKey;
  fetchImpl?: typeof fetch;
}): TokenVerifier {
  const base = opts.supabaseUrl.replace(/\/$/, "");
  const issuer = `${base}/auth/v1`;
  if (opts.jwks) {
    const jwks = opts.jwks;
    return async (token) => (await jwtVerify(token, jwks, { issuer, audience: "authenticated" })).payload;
  }
  if (opts.jwtSecret) {
    const secret = new TextEncoder().encode(opts.jwtSecret);
    return async (token) => (await jwtVerify(token, secret, { issuer, audience: "authenticated" })).payload;
  }
  const doFetch = opts.fetchImpl ?? fetch;
  return async (token) => {
    const res = await doFetch(`${issuer}/user`, {
      headers: { authorization: `Bearer ${token}`, apikey: opts.publishableKey ?? "" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`token rifiutato (${res.status})`);
    const user = (await res.json()) as { id?: string };
    const claims = decodeJwt(token);
    if (!user.id || claims.sub !== user.id || claims.iss !== issuer) throw new Error("token incoerente");
    return claims;
  };
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const now = () => new Date();

function hashPin(pin: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(pin, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

function checkPin(pin: string, stored: string): boolean {
  const [, saltHex, hashHex] = stored.split("$");
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = scryptSync(pin, Buffer.from(saltHex, "hex"), expected.length, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(actual, expected);
}

/** Blocco progressivo: 3 tentativi liberi, poi 30 s, 60 s, 120 s… fino a 15 minuti. */
export function lockDuration(failures: number): number {
  if (failures < PIN_FREE_ATTEMPTS) return 0;
  return Math.min(30_000 * 2 ** (failures - PIN_FREE_ATTEMPTS), PIN_MAX_LOCK_MS);
}

export class Auth {
  constructor(
    private readonly db: Db,
    private readonly users: () => readonly AuthUser[],
    private readonly verify: TokenVerifier | null,
  ) {}

  // ---------------------------------------------------------------- dispositivi

  /** Codice di primo avvio: permette di associare il primo dispositivo dell'admin. */
  setupCode(): string | null {
    if (this.listDevices().some((d) => !d.revokedAt)) return null;
    const existing = this.db
      .prepare("SELECT code FROM setup_code WHERE id = 1")
      .get() as { code: string } | undefined;
    if (existing) return existing.code;
    const code = String(randomInt(0, 100_000_000)).padStart(8, "0");
    this.db.prepare("INSERT INTO setup_code (id, code) VALUES (1, ?)").run(code);
    return code;
  }

  /** L'admin, online, genera un codice di associazione valido 10 minuti. */
  createPairingCode(actor: Actor): { code: string; expiresAt: string } {
    this.requireAdmin(actor);
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const expiresAt = new Date(Date.now() + PAIRING_TTL_MS).toISOString();
    this.db
      .prepare("INSERT INTO pairing_codes (code_hash, created_by, expires_at) VALUES (?, ?, ?)")
      .run(sha256(code), actor.userId, expiresAt);
    return { code, expiresAt };
  }

  pairDevice(input: { code: string; name: string; kind: Device["kind"] }): { device: Device; token: string } {
    const name = input.name.trim();
    if (!name || name.length > 80) throw new AuthError("INVALID_ARGUMENT", "Dai un nome al dispositivo.");
    const setup = this.setupCode();
    let createdBy: string | null = null;
    if (setup && input.code === setup) {
      this.db.prepare("DELETE FROM setup_code").run();
    } else {
      const row = this.db
        .prepare("SELECT created_by FROM pairing_codes WHERE code_hash = ? AND used_at IS NULL AND expires_at > ?")
        .get(sha256(input.code), now().toISOString()) as { created_by: string } | undefined;
      if (!row) throw new AuthError("INVALID_CODE", "Codice non valido o scaduto. Chiedine uno nuovo all'admin.");
      this.db.prepare("UPDATE pairing_codes SET used_at = ? WHERE code_hash = ?").run(now().toISOString(), sha256(input.code));
      createdBy = row.created_by;
    }
    const token = randomBytes(32).toString("base64url");
    const device: Device = { id: randomUUID(), name, kind: input.kind, pairedAt: now().toISOString(), revokedAt: null };
    this.db
      .prepare("INSERT INTO devices (id, name, kind, token_hash, paired_at, paired_by) VALUES (?, ?, ?, ?, ?, ?)")
      .run(device.id, device.name, device.kind, sha256(token), device.pairedAt, createdBy);
    return { device, token };
  }

  deviceFromToken(token: string | undefined): Device | null {
    if (!token) return null;
    const row = this.db
      .prepare("SELECT id, name, kind, paired_at, revoked_at FROM devices WHERE token_hash = ?")
      .get(sha256(token)) as { id: string; name: string; kind: Device["kind"]; paired_at: string; revoked_at: string | null } | undefined;
    if (!row || row.revoked_at) return null;
    return { id: row.id, name: row.name, kind: row.kind, pairedAt: row.paired_at, revokedAt: null };
  }

  listDevices(): Device[] {
    const rows = this.db
      .prepare("SELECT id, name, kind, paired_at, revoked_at FROM devices ORDER BY paired_at")
      .all() as { id: string; name: string; kind: Device["kind"]; paired_at: string; revoked_at: string | null }[];
    return rows.map((r) => ({ id: r.id, name: r.name, kind: r.kind, pairedAt: r.paired_at, revokedAt: r.revoked_at }));
  }

  revokeDevice(actor: Actor, deviceId: string): void {
    this.requireAdmin(actor);
    const res = this.db.prepare("UPDATE devices SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL").run(now().toISOString(), deviceId);
    if (res.changes === 0) throw new AuthError("INVALID_ARGUMENT", "Dispositivo non trovato o già revocato.");
    this.db.prepare("DELETE FROM sessions WHERE device_id = ?").run(deviceId);
  }

  // ------------------------------------------------------------------- sessioni

  async loginOnline(device: Device, accessToken: string): Promise<{ token: string; user: AuthUser; session: Session }> {
    if (!this.verify) throw new AuthError("INVALID_TOKEN", "Login online non configurato su questo hub.");
    let claims: JWTPayload;
    try {
      claims = await this.verify(accessToken);
    } catch {
      throw new AuthError("INVALID_TOKEN", "Accesso scaduto o non valido. Accedi di nuovo.");
    }
    const user = this.users().find((u) => u.id === claims.sub);
    if (!user) throw new AuthError("UNKNOWN_USER", "Il tuo profilo non è ancora attivo su questa sede. Chiedi all'admin.");
    const isAdmin = user.roles.includes("ADMIN") || user.roles.includes("SUPER_ADMIN");
    if (isAdmin && claims["aal"] !== "aal2") {
      throw new AuthError("MFA_REQUIRED", "Per gli admin serve il codice di verifica (MFA).");
    }
    this.db
      .prepare(
        `INSERT INTO user_auth (user_id, last_online_at, failures, locked_until) VALUES (?, ?, 0, NULL)
         ON CONFLICT (user_id) DO UPDATE SET last_online_at = excluded.last_online_at, failures = 0, locked_until = NULL`,
      )
      .run(user.id, now().toISOString());
    return { user, ...this.newSession(user.id, device.id, "ONLINE") };
  }

  setPin(session: Session, pin: string): void {
    if (session.method !== "ONLINE" && session.method !== "DEV") {
      throw new AuthError("FORBIDDEN", "Per impostare il PIN accedi con email e password.");
    }
    if (!/^\d{4,6}$/.test(pin)) throw new AuthError("INVALID_ARGUMENT", "Il PIN deve avere da 4 a 6 cifre.");
    if (/^(\d)\1+$/.test(pin) || "0123456789".includes(pin) || "9876543210".includes(pin)) {
      throw new AuthError("INVALID_ARGUMENT", "Scegli un PIN meno prevedibile.");
    }
    this.db
      .prepare(
        `INSERT INTO user_auth (user_id, pin_hash, last_online_at, failures) VALUES (?, ?, ?, 0)
         ON CONFLICT (user_id) DO UPDATE SET pin_hash = excluded.pin_hash`,
      )
      .run(session.userId, hashPin(pin), now().toISOString());
  }

  loginPin(device: Device, userId: string, pin: string): { token: string; user: AuthUser; session: Session } {
    const user = this.users().find((u) => u.id === userId);
    if (!user) throw new AuthError("UNKNOWN_USER", "Operatore non trovato.");
    const row = this.db
      .prepare("SELECT pin_hash, last_online_at, failures, locked_until FROM user_auth WHERE user_id = ?")
      .get(userId) as { pin_hash: string | null; last_online_at: string | null; failures: number; locked_until: string | null } | undefined;
    if (!row?.pin_hash) throw new AuthError("PIN_NOT_SET", "Non hai ancora un PIN: accedi con email e password.");
    const t = Date.now();
    if (row.locked_until && Date.parse(row.locked_until) > t) {
      const seconds = Math.ceil((Date.parse(row.locked_until) - t) / 1000);
      throw new AuthError("PIN_LOCKED", `Troppi tentativi. Riprova tra ${seconds} secondi.`, { retryAfterSeconds: seconds });
    }
    if (!row.last_online_at || t - Date.parse(row.last_online_at) > PIN_ONLINE_WINDOW_MS) {
      throw new AuthError("ONLINE_LOGIN_EXPIRED", "Sono passate più di 24 ore dall'ultimo accesso online: entra con email e password.");
    }
    if (!checkPin(pin, row.pin_hash)) {
      const failures = row.failures + 1;
      const lock = lockDuration(failures);
      this.db
        .prepare("UPDATE user_auth SET failures = ?, locked_until = ? WHERE user_id = ?")
        .run(failures, lock ? new Date(t + lock).toISOString() : null, userId);
      throw new AuthError(
        lock ? "PIN_LOCKED" : "PIN_WRONG",
        lock ? `PIN errato. Riprova tra ${Math.ceil(lock / 1000)} secondi.` : "PIN errato.",
        lock ? { retryAfterSeconds: Math.ceil(lock / 1000) } : { attemptsLeft: PIN_FREE_ATTEMPTS - failures },
      );
    }
    this.db.prepare("UPDATE user_auth SET failures = 0, locked_until = NULL WHERE user_id = ?").run(userId);
    return { user, ...this.newSession(user.id, device.id, "PIN") };
  }

  /** Solo sviluppo e demo (PLATEFORM_DEV_AUTH=1): sessione senza password. */
  loginDev(device: Device, userId: string): { token: string; user: AuthUser; session: Session } {
    const user = this.users().find((u) => u.id === userId);
    if (!user) throw new AuthError("UNKNOWN_USER", "Operatore non trovato.");
    return { user, ...this.newSession(user.id, device.id, "DEV") };
  }

  /** Operatori proposti nel cambio operatore di questo dispositivo. */
  operators(): { id: string; name: string; roles: AuthUser["roles"]; pin: boolean; onlineRecent: boolean }[] {
    const rows = this.db.prepare("SELECT user_id, pin_hash, last_online_at FROM user_auth").all() as {
      user_id: string;
      pin_hash: string | null;
      last_online_at: string | null;
    }[];
    const byId = new Map(rows.map((r) => [r.user_id, r]));
    return this.users().map((u) => {
      const r = byId.get(u.id);
      const recent = !!r?.last_online_at && Date.now() - Date.parse(r.last_online_at) <= PIN_ONLINE_WINDOW_MS;
      return { id: u.id, name: u.name, roles: u.roles, pin: !!r?.pin_hash, onlineRecent: recent };
    });
  }

  session(device: Device, token: string | undefined): { session: Session; actor: Actor; user: AuthUser } | null {
    if (!token) return null;
    const row = this.db
      .prepare("SELECT user_id, device_id, method, expires_at FROM sessions WHERE token_hash = ?")
      .get(sha256(token)) as { user_id: string; device_id: string; method: Session["method"]; expires_at: string } | undefined;
    if (!row || row.device_id !== device.id || Date.parse(row.expires_at) <= Date.now()) return null;
    const user = this.users().find((u) => u.id === row.user_id);
    if (!user) return null;
    return {
      session: { userId: row.user_id, deviceId: row.device_id, method: row.method, expiresAt: row.expires_at },
      actor: { userId: user.id, roles: user.roles },
      user,
    };
  }

  logout(token: string): void {
    this.db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token));
  }

  private newSession(userId: string, deviceId: string, method: Session["method"]) {
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
    this.db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now().toISOString());
    this.db
      .prepare("INSERT INTO sessions (token_hash, user_id, device_id, method, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(sha256(token), userId, deviceId, method, now().toISOString(), expiresAt);
    return { token, session: { userId, deviceId, method, expiresAt } satisfies Session };
  }

  private requireAdmin(actor: Actor) {
    if (!actor.roles.includes("ADMIN") && !actor.roles.includes("SUPER_ADMIN")) {
      throw new AuthError("FORBIDDEN", "Solo l'admin di sede può farlo.");
    }
  }
}
