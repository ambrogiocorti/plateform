import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { describe, expect, it } from "vitest";
import WebSocket from "ws";
import { buildServer } from "../src/server.js";
import { cmd, giulia, newEngine, table } from "./helpers.js";

/** Associa un dispositivo e apre una sessione di prova per `userId`. */
export async function devSession(app: FastifyInstance, userId: string) {
  const pair = (await app.inject({ method: "POST", url: "/api/dev/pair" })).json() as { token: string };
  const login = await app.inject({
    method: "POST",
    url: "/api/auth/dev",
    headers: { "x-plateform-device": pair.token },
    payload: { userId },
  });
  const session = (login.json() as { token: string }).token;
  return { device: pair.token, session, headers: { "x-plateform-device": pair.token, authorization: `Bearer ${session}` } };
}

describe("hub HTTP + WebSocket", () => {
  it("refuses requests without device and session", async () => {
    const app = await buildServer({ engine: newEngine(), devAuth: false });
    expect((await app.inject({ method: "GET", url: "/api/health" })).json()).toMatchObject({ ok: true, configured: true });
    const snap = await app.inject({ method: "GET", url: "/api/snapshot" });
    expect(snap.statusCode).toBe(401);
    expect(snap.json().error.code).toBe("DEVICE_NOT_PAIRED");
    expect((await app.inject({ method: "POST", url: "/api/commands", payload: {} })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: "/api/dev/pair" })).statusCode).toBe(404);
    await app.close();
  });

  it("rejects cross-origin requests", async () => {
    const app = await buildServer({ engine: newEngine() });
    const r = await app.inject({ method: "GET", url: "/api/auth/state", headers: { origin: "http://evil.example", host: "hub.local" } });
    expect(r.statusCode).toBe(403);
    const same = await app.inject({ method: "GET", url: "/api/auth/state", headers: { origin: "https://hub.local", host: "hub.local" } });
    expect(same.statusCode).toBe(200);
    await app.close();
  });

  it("maps domain errors to HTTP status codes", async () => {
    const app = await buildServer({ engine: newEngine(), devAuth: true });
    const { headers } = await devSession(app, giulia.userId);
    const billId = randomUUID();
    const open = await app.inject({ method: "POST", url: "/api/commands", headers, payload: cmd("bill.open", { billId, tableId: table(1).id, name: "T1", covers: 2 }) });
    expect(open.statusCode).toBe(200);
    const conflict = await app.inject({ method: "POST", url: "/api/commands", headers, payload: cmd("bill.request", { billId }, { expectedVersion: 99 }) });
    expect(conflict.statusCode).toBe(409);
    const missing = await app.inject({ method: "POST", url: "/api/commands", headers, payload: cmd("bill.request", { billId: randomUUID() }) });
    expect(missing.statusCode).toBe(404);
    const bad = await app.inject({ method: "POST", url: "/api/commands", headers, payload: { nope: true } });
    expect(bad.statusCode).toBe(422);
    const snap = await app.inject({ method: "GET", url: "/api/snapshot", headers });
    expect(snap.json().bills).toHaveLength(1);
    await app.close();
  });

  it("pushes committed events to authenticated sockets only", async () => {
    const app = await buildServer({ engine: newEngine(), devAuth: true });
    const s = await devSession(app, giulia.userId);
    await app.listen({ port: 0, host: "127.0.0.1" });
    const address = app.server.address();
    const port = typeof address === "object" && address ? address.port : 0;

    const anon = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const anonClosed = new Promise<number>((resolve) => anon.on("close", (code) => resolve(code)));
    anon.on("open", () => anon.send(JSON.stringify({ type: "auth", device: "x", session: "y" })));
    expect(await anonClosed).toBe(4401);

    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    ws.on("open", () => ws.send(JSON.stringify({ type: "auth", device: s.device, session: s.session })));
    const messages: Array<{ type: string; events?: Array<{ type: string }> }> = [];
    const gotEvent = new Promise<void>((resolve) => {
      ws.on("message", (raw) => {
        const m = JSON.parse(String(raw));
        messages.push(m);
        if (m.type === "hello") {
          void app.inject({
            method: "POST",
            url: "/api/commands",
            headers: s.headers,
            payload: cmd("bill.open", { billId: randomUUID(), tableId: null, name: "Banco", covers: 0 }),
          });
        }
        if (m.type === "events") resolve();
      });
    });
    await gotEvent;
    expect(messages[1]?.events?.[0]?.type).toBe("bill.opened");
    ws.close();
    await app.close();
  });
});
