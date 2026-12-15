import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import WebSocket from "ws";
import { buildServer } from "../src/server.js";
import { cmd, giulia, newEngine, table } from "./helpers.js";

describe("hub HTTP + WebSocket", () => {
  it("refuses unauthenticated requests", async () => {
    const app = await buildServer({ engine: newEngine(), devAuth: false });
    expect((await app.inject({ method: "GET", url: "/api/health" })).json()).toMatchObject({ ok: true, configured: true });
    expect((await app.inject({ method: "GET", url: "/api/snapshot" })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: "/api/commands", payload: {} })).statusCode).toBe(401);
    await app.close();
  });

  it("maps domain errors to HTTP status codes", async () => {
    const app = await buildServer({ engine: newEngine(), devAuth: true });
    const as = (userId: string) => ({ "x-plateform-dev-user": userId });
    const billId = randomUUID();
    const open = await app.inject({ method: "POST", url: "/api/commands", headers: as(giulia.userId), payload: cmd("bill.open", { billId, tableId: table(1).id, name: "T1", covers: 2 }) });
    expect(open.statusCode).toBe(200);
    const conflict = await app.inject({ method: "POST", url: "/api/commands", headers: as(giulia.userId), payload: cmd("bill.request", { billId }, { expectedVersion: 99 }) });
    expect(conflict.statusCode).toBe(409);
    const missing = await app.inject({ method: "POST", url: "/api/commands", headers: as(giulia.userId), payload: cmd("bill.request", { billId: randomUUID() }) });
    expect(missing.statusCode).toBe(404);
    const bad = await app.inject({ method: "POST", url: "/api/commands", headers: as(giulia.userId), payload: { nope: true } });
    expect(bad.statusCode).toBe(422);
    const snap = await app.inject({ method: "GET", url: "/api/snapshot", headers: as(giulia.userId) });
    expect(snap.json().bills).toHaveLength(1);
    await app.close();
  });

  it("pushes committed events to connected devices", async () => {
    const app = await buildServer({ engine: newEngine(), devAuth: true });
    await app.listen({ port: 0, host: "127.0.0.1" });
    const address = app.server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers: { "x-plateform-dev-user": giulia.userId } });
    const messages: Array<{ type: string; events?: Array<{ type: string }> }> = [];
    const gotEvent = new Promise<void>((resolve) => {
      ws.on("message", (raw) => {
        const m = JSON.parse(String(raw));
        messages.push(m);
        if (m.type === "hello") {
          void app.inject({
            method: "POST",
            url: "/api/commands",
            headers: { "x-plateform-dev-user": giulia.userId },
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
