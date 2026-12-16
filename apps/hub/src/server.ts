import fastifyStatic from "@fastify/static";
import websocket from "@fastify/websocket";
import type { Actor } from "@plateform/domain";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import type { WebSocket } from "ws";
import { z } from "zod";
import { Auth, AuthError, type Device, type TokenVerifier } from "./auth.js";
import type { Engine } from "./engine.js";

export interface ServerOptions {
  engine: Engine;
  /** Verifica dei token di Supabase Auth (null = login online non configurato). */
  verifier?: TokenVerifier | null;
  /**
   * SOLO SVILUPPO E DEMO: consente di entrare scegliendo il nome, senza password.
   * L'interfaccia mostra il banner «ambiente di prova».
   */
  devAuth?: boolean;
  logger?: boolean;
  /** Cartella con la web app staff compilata (apps/staff/dist) da servire in LAN. */
  staticDir?: string;
  /** Origini extra ammesse (es. server di sviluppo Vite). */
  allowedOrigins?: readonly string[];
}

const DEVICE_HEADER = "x-plateform-device";

const PairBody = z.object({
  code: z.string().regex(/^\d{6,8}$/),
  name: z.string().min(1).max(80),
  kind: z.enum(["PHONE", "TABLET", "PC", "PRINT_AGENT"]),
});
const OnlineBody = z.object({ accessToken: z.string().min(20).max(8192) });
const PinBody = z.object({ userId: z.string().uuid(), pin: z.string().regex(/^\d{4,6}$/) });
const SetPinBody = z.object({ pin: z.string() });
const DevBody = z.object({ userId: z.string().uuid() });

const STATUS: Record<string, number> = {
  UNAUTHENTICATED: 401,
  DEVICE_NOT_PAIRED: 401,
  INVALID_TOKEN: 401,
  ONLINE_LOGIN_EXPIRED: 401,
  INVALID_CODE: 400,
  INVALID_ARGUMENT: 400,
  UNKNOWN_USER: 403,
  MFA_REQUIRED: 403,
  FORBIDDEN: 403,
  PIN_NOT_SET: 409,
  PIN_WRONG: 401,
  PIN_LOCKED: 429,
};

function fail(reply: FastifyReply, code: string, message: string, details: Record<string, unknown> = {}) {
  return reply.code(STATUS[code] ?? 400).send({ ok: false, error: { code, message, details } });
}

export async function buildServer(opts: ServerOptions): Promise<FastifyInstance> {
  const { engine, devAuth = false, logger = false, staticDir, verifier = null, allowedOrigins = [] } = opts;
  const app = Fastify({ logger, bodyLimit: 256 * 1024, trustProxy: false });
  await app.register(websocket);
  const auth = new Auth(engine.database(), () => engine.config()?.users ?? [], verifier);
  const sockets = new Map<WebSocket, string>();

  // Solo richieste dalla stessa origine (o da quelle elencate): niente CSRF dalla rete ospiti.
  app.addHook("onRequest", async (req, reply) => {
    const origin = req.headers.origin;
    if (!origin || devAuth) return;
    let host: string;
    try {
      host = new URL(origin).host;
    } catch {
      return fail(reply, "FORBIDDEN", "Origine non valida.");
    }
    if (host !== req.headers.host && !allowedOrigins.includes(origin)) {
      return fail(reply, "FORBIDDEN", "Richiesta da un'origine non ammessa.");
    }
  });

  // Tentativi di associazione: massimo 10 al minuto per indirizzo.
  const pairAttempts = new Map<string, { count: number; reset: number }>();
  function pairRateLimited(ip: string): boolean {
    const t = Date.now();
    const cur = pairAttempts.get(ip);
    if (!cur || cur.reset < t) {
      pairAttempts.set(ip, { count: 1, reset: t + 60_000 });
      return false;
    }
    cur.count += 1;
    return cur.count > 10;
  }

  function deviceOf(req: FastifyRequest): Device | null {
    const token = req.headers[DEVICE_HEADER];
    return auth.deviceFromToken(typeof token === "string" ? token : undefined);
  }

  function bearer(req: FastifyRequest): string | undefined {
    const h = req.headers.authorization;
    return h?.startsWith("Bearer ") ? h.slice(7) : undefined;
  }

  function sessionOf(req: FastifyRequest) {
    const device = deviceOf(req);
    if (!device) return null;
    return auth.session(device, bearer(req));
  }

  function guard<T>(reply: FastifyReply, fn: () => T): T | FastifyReply {
    try {
      return fn();
    } catch (e) {
      if (e instanceof AuthError) return fail(reply, e.code, e.message, e.details);
      throw e;
    }
  }

  function broadcast(message: unknown) {
    const data = JSON.stringify(message);
    for (const [s] of sockets) if (s.readyState === s.OPEN) s.send(data);
  }

  // ------------------------------------------------------------------ pubbliche

  app.get("/api/health", async () => {
    const snap = engine.snapshot();
    return { ok: true, configured: snap.config !== null, configVersion: snap.config?.version ?? null, seq: snap.seq, generation: snap.generation };
  });

  app.get("/api/auth/state", async (req) => {
    const device = deviceOf(req);
    return {
      device: device ? { id: device.id, name: device.name, kind: device.kind } : null,
      setupRequired: auth.setupCode() !== null,
      onlineLogin: verifier !== null,
      devAuth,
      venueName: engine.config()?.venueName ?? null,
    };
  });

  app.post("/api/auth/pair", async (req, reply) => {
    if (pairRateLimited(req.ip)) return fail(reply, "PIN_LOCKED", "Troppi tentativi. Riprova tra un minuto.");
    const body = PairBody.safeParse(req.body);
    if (!body.success) return fail(reply, "INVALID_CODE", "Inserisci il codice che vedi sullo schermo dell'admin.");
    return guard(reply, () => {
      const { device, token } = auth.pairDevice(body.data);
      return { ok: true, device, token };
    });
  });

  // -------------------------------------------------- con dispositivo associato

  app.get("/api/auth/operators", async (req, reply) => {
    if (!deviceOf(req)) return fail(reply, "DEVICE_NOT_PAIRED", "Questo dispositivo non è associato all'hub.");
    return { ok: true, operators: auth.operators() };
  });

  app.post("/api/auth/online", async (req, reply) => {
    const device = deviceOf(req);
    if (!device) return fail(reply, "DEVICE_NOT_PAIRED", "Questo dispositivo non è associato all'hub.");
    const body = OnlineBody.safeParse(req.body);
    if (!body.success) return fail(reply, "INVALID_TOKEN", "Accesso non valido.");
    try {
      const r = await auth.loginOnline(device, body.data.accessToken);
      return { ok: true, token: r.token, user: r.user, session: r.session };
    } catch (e) {
      if (e instanceof AuthError) return fail(reply, e.code, e.message, e.details);
      throw e;
    }
  });

  app.post("/api/auth/pin", async (req, reply) => {
    const device = deviceOf(req);
    if (!device) return fail(reply, "DEVICE_NOT_PAIRED", "Questo dispositivo non è associato all'hub.");
    const body = PinBody.safeParse(req.body);
    if (!body.success) return fail(reply, "INVALID_ARGUMENT", "Il PIN ha da 4 a 6 cifre.");
    return guard(reply, () => {
      const r = auth.loginPin(device, body.data.userId, body.data.pin);
      return { ok: true, token: r.token, user: r.user, session: r.session };
    });
  });

  if (devAuth) {
    app.post("/api/dev/pair", async () => {
      const code = auth.setupCode();
      const { device, token } = code
        ? auth.pairDevice({ code, name: "Dispositivo di prova", kind: "PC" })
        : (() => {
            const admin = engine.config()?.users.find((u) => u.roles.includes("ADMIN"));
            if (!admin) throw new Error("demo senza admin");
            const pairing = auth.createPairingCode({ userId: admin.id, roles: admin.roles });
            return auth.pairDevice({ code: pairing.code, name: "Dispositivo di prova", kind: "PC" });
          })();
      return { ok: true, device, token };
    });
    app.post("/api/auth/dev", async (req, reply) => {
      const device = deviceOf(req);
      if (!device) return fail(reply, "DEVICE_NOT_PAIRED", "Questo dispositivo non è associato all'hub.");
      const body = DevBody.safeParse(req.body);
      if (!body.success) return fail(reply, "INVALID_ARGUMENT", "Utente non valido.");
      return guard(reply, () => {
        const r = auth.loginDev(device, body.data.userId);
        return { ok: true, token: r.token, user: r.user, session: r.session };
      });
    });
  }

  // ------------------------------------------------------------- con sessione

  async function requireSession(req: FastifyRequest, reply: FastifyReply) {
    const device = deviceOf(req);
    if (!device) {
      await fail(reply, "DEVICE_NOT_PAIRED", "Questo dispositivo non è associato all'hub.");
      return null;
    }
    const s = auth.session(device, bearer(req));
    if (!s) {
      await fail(reply, "UNAUTHENTICATED", "Accedi per continuare.");
      return null;
    }
    return s;
  }

  app.get("/api/auth/me", async (req, reply) => {
    const s = await requireSession(req, reply);
    if (!s) return reply;
    return { ok: true, user: s.user, session: s.session };
  });

  app.post("/api/auth/logout", async (req) => {
    const token = bearer(req);
    if (token) auth.logout(token);
    return { ok: true };
  });

  app.post("/api/auth/pin/set", async (req, reply) => {
    const s = await requireSession(req, reply);
    if (!s) return reply;
    const body = SetPinBody.safeParse(req.body);
    if (!body.success) return fail(reply, "INVALID_ARGUMENT", "Il PIN deve avere da 4 a 6 cifre.");
    return guard(reply, () => {
      auth.setPin(s.session, body.data.pin);
      return { ok: true };
    });
  });

  app.post("/api/devices/pairing-code", async (req, reply) => {
    const s = await requireSession(req, reply);
    if (!s) return reply;
    return guard(reply, () => ({ ok: true, ...auth.createPairingCode(s.actor) }));
  });

  app.get("/api/devices", async (req, reply) => {
    const s = await requireSession(req, reply);
    if (!s) return reply;
    if (!s.actor.roles.some((r) => r === "ADMIN" || r === "SUPER_ADMIN")) return fail(reply, "FORBIDDEN", "Solo l'admin di sede.");
    return { ok: true, devices: auth.listDevices() };
  });

  app.post<{ Params: { id: string } }>("/api/devices/:id/revoke", async (req, reply) => {
    const s = await requireSession(req, reply);
    if (!s) return reply;
    return guard(reply, () => {
      auth.revokeDevice(s.actor, req.params.id);
      for (const [socket, deviceId] of sockets) if (deviceId === req.params.id) socket.close(4401, "revoked");
      return { ok: true };
    });
  });

  app.get("/api/snapshot", async (req, reply) => {
    const s = await requireSession(req, reply);
    if (!s) return reply;
    return engine.snapshot();
  });

  app.post("/api/commands", async (req, reply) => {
    const s = await requireSession(req, reply);
    if (!s) return reply;
    const actor: Actor = s.actor;
    const result = engine.execute(req.body, actor);
    if (result.ok) {
      if (!result.duplicate && result.events.length > 0) broadcast({ type: "events", events: result.events });
      return result;
    }
    const status =
      result.error.code === "FORBIDDEN" || result.error.code === "MODULE_DISABLED"
        ? 403
        : result.error.code === "NOT_FOUND"
          ? 404
          : result.error.code === "VERSION_CONFLICT"
            ? 409
            : 422;
    return reply.code(status).send(result);
  });

  // WebSocket: il browser non può mettere intestazioni, quindi il primo messaggio
  // porta dispositivo e sessione ({type:"auth"}); senza, la connessione si chiude.
  app.get("/ws", { websocket: true }, (socket) => {
    const timer = setTimeout(() => socket.close(4401, "unauthenticated"), 5000);
    socket.once("message", (raw) => {
      clearTimeout(timer);
      let msg: { type?: unknown; device?: unknown; session?: unknown };
      try {
        msg = JSON.parse(String(raw));
      } catch {
        socket.close(4400, "bad message");
        return;
      }
      const device = typeof msg.device === "string" ? auth.deviceFromToken(msg.device) : null;
      const s = device && typeof msg.session === "string" ? auth.session(device, msg.session) : null;
      if (msg.type !== "auth" || !device || !s) {
        socket.close(4401, "unauthenticated");
        return;
      }
      sockets.set(socket, device.id);
      // Il client ricarica /api/snapshot dopo ogni (ri)connessione, poi applica gli eventi per seq.
      socket.send(JSON.stringify({ type: "hello", seq: engine.snapshot().seq }));
    });
    socket.on("close", () => {
      clearTimeout(timer);
      sockets.delete(socket);
    });
  });

  if (staticDir) {
    await app.register(fastifyStatic, { root: staticDir, prefix: "/" });
    // Le rotte della web app (React Router) tornano a index.html.
    app.setNotFoundHandler((req, reply) => {
      if (req.method === "GET" && !req.url.startsWith("/api/") && !req.url.startsWith("/ws")) {
        return reply.sendFile("index.html");
      }
      return reply.code(404).send({ ok: false, error: { code: "NOT_FOUND", message: "Risorsa non trovata." } });
    });
  }

  app.decorate("auth", auth);
  return app;
}
