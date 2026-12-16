import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

/**
 * Prova le migrazioni su un Postgres vero (locale o servizio della CI).
 * PLATEFORM_TEST_PG = stringa di connessione di un superutente.
 * Senza variabile i test vengono saltati, tranne in CI (PLATEFORM_REQUIRE_PG=1).
 */
export const PG_URL = process.env.PLATEFORM_TEST_PG;
if (!PG_URL && process.env.PLATEFORM_REQUIRE_PG === "1") {
  throw new Error("PLATEFORM_TEST_PG mancante: i test del database sono obbligatori in CI");
}

const root = join(import.meta.dirname, "..");

export function migrationFiles(): string[] {
  const dir = join(root, "migrations");
  return readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((f) => join(dir, f));
}

export interface TestDb {
  readonly admin: pg.Client;
  readonly url: string;
  close(): Promise<void>;
}

/** Crea un database vuoto, applica lo stub di Supabase e tutte le migrazioni. */
export async function freshDb(): Promise<TestDb> {
  const server = new pg.Client({ connectionString: PG_URL });
  await server.connect();
  const name = `plateform_test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  await server.query(`create database ${name}`);
  const url = new URL(PG_URL!);
  url.pathname = `/${name}`;
  const admin = new pg.Client({ connectionString: url.toString() });
  await admin.connect();
  await admin.query(readFileSync(join(root, "tests", "stub_auth.sql"), "utf8"));
  for (const file of migrationFiles()) await admin.query(readFileSync(file, "utf8"));
  return {
    admin,
    url: url.toString(),
    async close() {
      await admin.end();
      await server.query(`drop database ${name} with (force)`);
      await server.end();
    },
  };
}

export interface Session {
  readonly sub?: string;
  readonly aal?: "aal1" | "aal2";
  readonly role?: "authenticated" | "anon";
  readonly userMetadata?: Record<string, unknown>;
}

/** Esegue `sql` come farebbe PostgREST per quella sessione, in una transazione annullata. */
export async function as<T extends pg.QueryResultRow = pg.QueryResultRow>(
  db: TestDb,
  session: Session,
  sql: string,
  params: unknown[] = [],
): Promise<pg.QueryResult<T>> {
  const c = db.admin;
  await c.query("begin");
  try {
    const role = session.role ?? "authenticated";
    const claims = JSON.stringify({
      sub: session.sub,
      role,
      aal: session.aal ?? "aal1",
      user_metadata: session.userMetadata ?? {},
    });
    await c.query("select set_config('request.jwt.claims', $1, true)", [claims]);
    await c.query(`set local role ${role}`);
    const res = await c.query<T>(sql, params);
    // Effetti visibili al superutente dentro la stessa transazione:
    await c.query("reset role");
    lastAudit = (await c.query("select * from public.audit_log order by id")).rows;
    return res;
  } finally {
    await c.query("rollback");
  }
}

/** Righe di audit viste alla fine dell'ultima chiamata `as` (prima del rollback). */
export let lastAudit: Record<string, unknown>[] = [];

/** Come `as` ma restituisce il codice d'errore Postgres, o "ok". */
export async function attempt(db: TestDb, session: Session, sql: string, params: unknown[] = []) {
  try {
    const r = await as(db, session, sql, params);
    return { code: "ok" as const, rowCount: r.rowCount ?? 0, rows: r.rows };
  } catch (e) {
    const err = e as { code?: string; message: string };
    return { code: err.code ?? "error", rowCount: 0, rows: [], message: err.message };
  }
}
