import { DatabaseSync } from "node:sqlite";

/**
 * SQLite store of the venue hub (node:sqlite, WAL). Entities are stored as
 * JSON documents with a version column; the domain package owns their shape.
 * Every command runs inside one IMMEDIATE transaction (see engine.ts).
 */
export type Db = DatabaseSync;

const MIGRATIONS: string[] = [
  `CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
   CREATE TABLE config (id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL, data TEXT NOT NULL);
   CREATE TABLE processed_commands (
     idempotency_key TEXT PRIMARY KEY,
     command_id TEXT NOT NULL,
     result TEXT NOT NULL,
     created_at TEXT NOT NULL
   );
   CREATE TABLE bills (id TEXT PRIMARY KEY, data TEXT NOT NULL, version INTEGER NOT NULL);
   CREATE TABLE items (id TEXT PRIMARY KEY, bill_id TEXT NOT NULL, data TEXT NOT NULL, version INTEGER NOT NULL);
   CREATE INDEX items_bill ON items(bill_id);
   CREATE TABLE bill_service (bill_id TEXT PRIMARY KEY, current_course INTEGER NOT NULL);
   CREATE TABLE counters (product_id TEXT PRIMARY KEY, data TEXT NOT NULL);
   CREATE TABLE outbox (
     seq INTEGER PRIMARY KEY AUTOINCREMENT,
     generation INTEGER NOT NULL,
     type TEXT NOT NULL,
     payload TEXT NOT NULL,
     actor_id TEXT NOT NULL,
     command_id TEXT NOT NULL,
     created_at TEXT NOT NULL,
     synced_at TEXT
   );`,
  `CREATE TABLE days (
     id TEXT PRIMARY KEY,
     opened_at TEXT NOT NULL,
     opened_by TEXT NOT NULL,
     opening_float INTEGER NOT NULL,
     next_pickup INTEGER NOT NULL DEFAULT 1,
     closed_at TEXT,
     closed_by TEXT,
     summary TEXT
   );
   CREATE TABLE payments_log (
     payment_id TEXT PRIMARY KEY,
     bill_id TEXT NOT NULL,
     day_id TEXT NOT NULL REFERENCES days(id),
     method TEXT NOT NULL,
     amount INTEGER NOT NULL,
     tip INTEGER NOT NULL,
     voided INTEGER NOT NULL DEFAULT 0,
     operator_id TEXT NOT NULL,
     at TEXT NOT NULL
   );
   CREATE INDEX payments_day ON payments_log(day_id);`,
  `CREATE TABLE devices (
     id TEXT PRIMARY KEY,
     name TEXT NOT NULL,
     kind TEXT NOT NULL,
     token_hash TEXT NOT NULL UNIQUE,
     paired_at TEXT NOT NULL,
     paired_by TEXT,
     revoked_at TEXT
   );
   CREATE TABLE pairing_codes (
     code_hash TEXT PRIMARY KEY,
     created_by TEXT NOT NULL,
     expires_at TEXT NOT NULL,
     used_at TEXT
   );
   CREATE TABLE setup_code (id INTEGER PRIMARY KEY CHECK (id = 1), code TEXT NOT NULL);
   CREATE TABLE sessions (
     token_hash TEXT PRIMARY KEY,
     user_id TEXT NOT NULL,
     device_id TEXT NOT NULL REFERENCES devices(id),
     method TEXT NOT NULL,
     created_at TEXT NOT NULL,
     expires_at TEXT NOT NULL
   );
   CREATE TABLE user_auth (
     user_id TEXT PRIMARY KEY,
     pin_hash TEXT,
     last_online_at TEXT,
     failures INTEGER NOT NULL DEFAULT 0,
     locked_until TEXT
   );`,
];

export function openDb(path: string): Db {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  const current = Number((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version);
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.exec("BEGIN");
    db.exec(MIGRATIONS[v] ?? "");
    db.exec(`PRAGMA user_version = ${v + 1}`);
    db.exec("COMMIT");
  }
  if (!db.prepare("SELECT 1 FROM meta WHERE key = 'hub_generation'").get()) {
    db.prepare("INSERT INTO meta (key, value) VALUES ('hub_generation', '1')").run();
  }
  return db;
}

export function getGeneration(db: Db): number {
  const row = db.prepare("SELECT value FROM meta WHERE key = 'hub_generation'").get() as { value: string };
  return Number(row.value);
}

/** Runs `fn` in an IMMEDIATE transaction; rolls back on throw or on `{ rollback: true }`. */
export function transaction<T>(db: Db, fn: () => { value: T; rollback: boolean }): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const { value, rollback } = fn();
    db.exec(rollback ? "ROLLBACK" : "COMMIT");
    return value;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
