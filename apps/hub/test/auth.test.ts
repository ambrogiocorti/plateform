import { exportJWK, generateKeyPair, SignJWT, createLocalJWKSet } from "jose";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { lockDuration, supabaseVerifier } from "../src/auth.js";
import { buildServer } from "../src/server.js";
import { admin, giulia, newEngine } from "./helpers.js";

const SUPABASE = "https://example.supabase.co";
let privateKey: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];
let verifier: ReturnType<typeof supabaseVerifier>;

beforeAll(async () => {
  const pair = await generateKeyPair("ES256");
  privateKey = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "ES256" };
  verifier = supabaseVerifier({ supabaseUrl: SUPABASE, jwks: createLocalJWKSet({ keys: [jwk] }) });
});

afterEach(() => vi.useRealTimers());

const token = (sub: string, aal = "aal1", iss = `${SUPABASE}/auth/v1`) =>
  new SignJWT({ aal, role: "authenticated" })
    .setProtectedHeader({ alg: "ES256", kid: "k1" })
    .setSubject(sub)
    .setIssuer(iss)
    .setAudience("authenticated")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(privateKey);

async function setup() {
  const engine = newEngine();
  const app = await buildServer({ engine, verifier });
  const state = (await app.inject({ method: "GET", url: "/api/auth/state" })).json();
  expect(state.setupRequired).toBe(true);
  const code = (app as unknown as { auth: { setupCode(): string } }).auth.setupCode();
  const pair = await app.inject({ method: "POST", url: "/api/auth/pair", payload: { code, name: "PC cassa", kind: "PC" } });
  expect(pair.statusCode).toBe(200);
  const device = pair.json().token as string;
  return { app, device, dh: { "x-plateform-device": device } };
}

describe("associazione dispositivi", () => {
  it("usa il codice di primo avvio una volta sola, poi solo codici dell'admin", async () => {
    const { app, dh } = await setup();
    expect((await app.inject({ method: "GET", url: "/api/auth/state" })).json().setupRequired).toBe(false);
    const wrong = await app.inject({ method: "POST", url: "/api/auth/pair", payload: { code: "000000", name: "X", kind: "PHONE" } });
    expect(wrong.json().error.code).toBe("INVALID_CODE");

    const login = await app.inject({ method: "POST", url: "/api/auth/online", headers: dh, payload: { accessToken: await token(admin.userId, "aal2") } });
    const ah = { ...dh, authorization: `Bearer ${login.json().token}` };
    const code = (await app.inject({ method: "POST", url: "/api/devices/pairing-code", headers: ah })).json().code as string;
    const phone = await app.inject({ method: "POST", url: "/api/auth/pair", payload: { code, name: "Telefono Giulia", kind: "PHONE" } });
    expect(phone.statusCode).toBe(200);
    const again = await app.inject({ method: "POST", url: "/api/auth/pair", payload: { code, name: "Copia", kind: "PHONE" } });
    expect(again.statusCode).toBe(400);

    // Revoca: il dispositivo non entra più.
    const ph = { "x-plateform-device": phone.json().token as string };
    await app.inject({ method: "POST", url: `/api/devices/${phone.json().device.id}/revoke`, headers: ah });
    expect((await app.inject({ method: "GET", url: "/api/auth/operators", headers: ph })).statusCode).toBe(401);
    await app.close();
  });

  it("il cameriere non può generare codici", async () => {
    const { app, dh } = await setup();
    const login = await app.inject({ method: "POST", url: "/api/auth/online", headers: dh, payload: { accessToken: await token(giulia.userId) } });
    const r = await app.inject({ method: "POST", url: "/api/devices/pairing-code", headers: { ...dh, authorization: `Bearer ${login.json().token}` } });
    expect(r.statusCode).toBe(403);
    await app.close();
  });
});

describe("login online", () => {
  it("accetta solo token firmati del progetto e utenti configurati", async () => {
    const { app, dh } = await setup();
    const post = async (accessToken: string) => app.inject({ method: "POST", url: "/api/auth/online", headers: dh, payload: { accessToken } });
    expect((await post(await token(giulia.userId, "aal1", "https://other.supabase.co/auth/v1"))).json().error.code).toBe("INVALID_TOKEN");
    expect((await post("x".repeat(40))).json().error.code).toBe("INVALID_TOKEN");
    expect((await post(await token("00000000-0000-4000-8000-000000000099"))).json().error.code).toBe("UNKNOWN_USER");
    const ok = await post(await token(giulia.userId));
    expect(ok.statusCode).toBe(200);
    const me = await app.inject({ method: "GET", url: "/api/auth/me", headers: { ...dh, authorization: `Bearer ${ok.json().token}` } });
    expect(me.json().user.name).toMatch(/^Giulia/);
    await app.close();
  });

  it("chiede la MFA agli admin", async () => {
    const { app, dh } = await setup();
    const r = await app.inject({ method: "POST", url: "/api/auth/online", headers: dh, payload: { accessToken: await token(admin.userId, "aal1") } });
    expect(r.statusCode).toBe(403);
    expect(r.json().error.code).toBe("MFA_REQUIRED");
    await app.close();
  });

  it("la sessione vale solo sul dispositivo che l'ha aperta", async () => {
    const { app, dh } = await setup();
    const s = (await app.inject({ method: "POST", url: "/api/auth/online", headers: dh, payload: { accessToken: await token(giulia.userId) } })).json().token;
    const r = await app.inject({ method: "GET", url: "/api/snapshot", headers: { "x-plateform-device": "rubato", authorization: `Bearer ${s}` } });
    expect(r.statusCode).toBe(401);
    await app.close();
  });
});

describe("PIN", () => {
  it("si imposta dopo il login online e blocca dopo 3 errori", async () => {
    const { app, dh } = await setup();
    const online = (await app.inject({ method: "POST", url: "/api/auth/online", headers: dh, payload: { accessToken: await token(giulia.userId) } })).json().token;
    const sh = { ...dh, authorization: `Bearer ${online}` };
    expect((await app.inject({ method: "POST", url: "/api/auth/pin/set", headers: sh, payload: { pin: "1111" } })).statusCode).toBe(400);
    expect((await app.inject({ method: "POST", url: "/api/auth/pin/set", headers: sh, payload: { pin: "4827" } })).statusCode).toBe(200);

    const pin = (p: string) => app.inject({ method: "POST", url: "/api/auth/pin", headers: dh, payload: { userId: giulia.userId, pin: p } });
    const ok = await pin("4827");
    expect(ok.statusCode).toBe(200);
    // Una sessione da PIN non può cambiare il PIN.
    const viaPin = await app.inject({ method: "POST", url: "/api/auth/pin/set", headers: { ...dh, authorization: `Bearer ${ok.json().token}` }, payload: { pin: "5938" } });
    expect(viaPin.statusCode).toBe(403);

    expect((await pin("0000")).json().error.code).toBe("PIN_WRONG");
    expect((await pin("0000")).json().error.code).toBe("PIN_WRONG");
    const locked = await pin("0000");
    expect(locked.statusCode).toBe(429);
    expect((await pin("4827")).json().error.code).toBe("PIN_LOCKED");
    const ops = (await app.inject({ method: "GET", url: "/api/auth/operators", headers: dh })).json().operators;
    expect(ops.find((o: { id: string }) => o.id === giulia.userId)).toMatchObject({ pin: true, onlineRecent: true });
    await app.close();
  });

  it("richiede un login online nelle ultime 24 ore", async () => {
    const { app, dh } = await setup();
    const online = (await app.inject({ method: "POST", url: "/api/auth/online", headers: dh, payload: { accessToken: await token(giulia.userId) } })).json().token;
    await app.inject({ method: "POST", url: "/api/auth/pin/set", headers: { ...dh, authorization: `Bearer ${online}` }, payload: { pin: "4827" } });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 25 * 60 * 60 * 1000);
    const r = await app.inject({ method: "POST", url: "/api/auth/pin", headers: dh, payload: { userId: giulia.userId, pin: "4827" } });
    expect(r.json().error.code).toBe("ONLINE_LOGIN_EXPIRED");
    await app.close();
  });

  it("raddoppia il blocco fino a 15 minuti", () => {
    expect([0, 1, 2, 3, 4, 5, 20].map(lockDuration)).toEqual([0, 0, 0, 30_000, 60_000, 120_000, 900_000]);
  });
});

describe("verifica remota del token", () => {
  it("accetta solo token che Supabase riconosce", async () => {
    const jwt = await token(giulia.userId);
    const ok = supabaseVerifier({
      supabaseUrl: SUPABASE,
      fetchImpl: (async () => new Response(JSON.stringify({ id: giulia.userId }), { status: 200 })) as typeof fetch,
    });
    expect((await ok(jwt)).sub).toBe(giulia.userId);
    const refused = supabaseVerifier({ supabaseUrl: SUPABASE, fetchImpl: (async () => new Response("{}", { status: 401 })) as typeof fetch });
    await expect(refused(jwt)).rejects.toThrow();
    const mismatch = supabaseVerifier({
      supabaseUrl: SUPABASE,
      fetchImpl: (async () => new Response(JSON.stringify({ id: admin.userId }), { status: 200 })) as typeof fetch,
    });
    await expect(mismatch(jwt)).rejects.toThrow();
  });
});
