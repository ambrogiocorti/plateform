import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Auth, supabaseVerifier } from "./auth.js";
import { openDb } from "./db.js";
import { Engine } from "./engine.js";
import { buildServer } from "./server.js";

const env = process.env;
const dbPath = env.PLATEFORM_DB ?? "plateform-hub.sqlite";
const port = Number(env.PORT ?? 8443);
const devAuth = env.PLATEFORM_DEV_AUTH === "1";

const engine = new Engine(openDb(dbPath));
if (env.PLATEFORM_SNAPSHOT) {
  const applied = engine.applyConfig(JSON.parse(readFileSync(env.PLATEFORM_SNAPSHOT, "utf8")));
  if (!applied.ok) {
    console.error(`Configurazione non applicata: ${applied.error.message}`);
    process.exit(1);
  }
}

const verifier = env.PLATEFORM_SUPABASE_URL
  ? supabaseVerifier({
      supabaseUrl: env.PLATEFORM_SUPABASE_URL,
      ...(env.PLATEFORM_SUPABASE_PUBLISHABLE_KEY ? { publishableKey: env.PLATEFORM_SUPABASE_PUBLISHABLE_KEY } : {}),
      ...(env.PLATEFORM_SUPABASE_JWT_SECRET ? { jwtSecret: env.PLATEFORM_SUPABASE_JWT_SECRET } : {}),
    })
  : null;
if (!verifier && !devAuth) {
  console.error("Manca PLATEFORM_SUPABASE_URL: senza login online nessuno può accedere.");
  process.exit(1);
}
if (devAuth) console.warn("ATTENZIONE: accesso di prova attivo (PLATEFORM_DEV_AUTH=1). Non usare in servizio.");

const staticDir = env.PLATEFORM_STATIC;
const app = await buildServer({
  engine,
  verifier,
  devAuth,
  logger: true,
  ...(staticDir ? { staticDir: resolve(staticDir) } : {}),
  allowedOrigins: (env.PLATEFORM_ALLOWED_ORIGINS ?? "").split(",").filter(Boolean),
});
await app.listen({ host: "0.0.0.0", port });

const setup = new Auth(engine.database(), () => engine.config()?.users ?? [], null).setupCode();
if (setup) {
  console.log(`\n  Primo avvio: associa il dispositivo dell'admin con il codice ${setup}\n`);
}
