import fastifyStatic from "@fastify/static";
import websocket from "@fastify/websocket";
import type { Actor } from "@plateform/domain";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import type { WebSocket } from "ws";
import type { Engine } from "./engine.js";

export interface ServerOptions {
  engine: Engine;
  /**
   * DEVELOPMENT ONLY: identify the operator with the `x-plateform-dev-user`
   * header (a user id from the configuration). Real sessions (Supabase login +
   * PIN + device identity) replace this before any real use; the hub refuses
   * to start with dev auth unless explicitly asked.
   */
  devAuth: boolean;
  logger?: boolean;
  /** Folder with the built staff app (apps/staff/dist) to serve on the LAN. */
  staticDir?: string;
}

export async function buildServer({ engine, devAuth, logger = false, staticDir }: ServerOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger, bodyLimit: 256 * 1024 });
  await app.register(websocket);
  const sockets = new Set<WebSocket>();

  function resolveActor(req: FastifyRequest): Actor | null {
    if (!devAuth) return null;
    // Browsers cannot set headers on WebSocket: the dev user may come as ?devUser=.
    const fromQuery = (req.query as { devUser?: unknown } | undefined)?.devUser;
    const userId = req.headers["x-plateform-dev-user"] ?? fromQuery;
    if (typeof userId !== "string") return null;
    const user = engine.config()?.users.find((u) => u.id === userId);
    return user ? { userId: user.id, roles: user.roles } : null;
  }

  function broadcast(message: unknown) {
    const data = JSON.stringify(message);
    for (const s of sockets) if (s.readyState === s.OPEN) s.send(data);
  }

  app.get("/api/health", async () => {
    const snap = engine.snapshot();
    return { ok: true, configured: snap.config !== null, configVersion: snap.config?.version ?? null, seq: snap.seq, generation: snap.generation };
  });

  if (devAuth) {
    // DEVELOPMENT ONLY: list of users for the "who are you?" screen.
    app.get("/api/dev/users", async () => engine.config()?.users ?? []);
  }

  app.get("/api/snapshot", async (req, reply) => {
    if (!resolveActor(req)) return reply.code(401).send({ error: { code: "UNAUTHENTICATED", message: "Accedi per continuare." } });
    return engine.snapshot();
  });

  app.post("/api/commands", async (req, reply) => {
    const actor = resolveActor(req);
    if (!actor) return reply.code(401).send({ error: { code: "UNAUTHENTICATED", message: "Accedi per continuare." } });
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

  app.get("/ws", { websocket: true }, (socket, req) => {
    if (!resolveActor(req)) {
      socket.close(4401, "unauthenticated");
      return;
    }
    sockets.add(socket);
    // Clients reload /api/snapshot after every (re)connection, then apply events by seq.
    socket.send(JSON.stringify({ type: "hello", seq: engine.snapshot().seq }));
    socket.on("close", () => sockets.delete(socket));
  });

  if (staticDir) {
    await app.register(fastifyStatic, { root: staticDir, prefix: "/" });
  }

  return app;
}
