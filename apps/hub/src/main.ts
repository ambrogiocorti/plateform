import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { openDb } from "./db.js";
import { Engine } from "./engine.js";
import { buildServer } from "./server.js";

const dbPath = process.env.PLATEFORM_DB ?? "plateform-hub.sqlite";
const snapshotPath = process.env.PLATEFORM_SNAPSHOT;
const port = Number(process.env.PORT ?? 8443);
const devAuth = process.env.PLATEFORM_DEV_AUTH === "1";

const engine = new Engine(openDb(dbPath));
if (snapshotPath) {
  const applied = engine.applyConfig(JSON.parse(readFileSync(snapshotPath, "utf8")));
  if (!applied.ok) {
    console.error(`Configurazione non applicata: ${applied.error.message}`);
    process.exit(1);
  }
}
if (devAuth) console.warn("ATTENZIONE: accesso di sviluppo attivo (PLATEFORM_DEV_AUTH=1). Non usare in servizio.");

const staticDir = process.env.PLATEFORM_STATIC;
const app = await buildServer({ engine, devAuth, logger: true, ...(staticDir ? { staticDir: resolve(staticDir) } : {}) });
await app.listen({ host: "0.0.0.0", port });
