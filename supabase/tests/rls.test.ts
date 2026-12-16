import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PG_URL, as, attempt, freshDb, lastAudit, type TestDb } from "./harness.js";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG_A = id(1), ORG_B = id(2);
const VENUE_A1 = id(11), VENUE_A2 = id(12), VENUE_B1 = id(21);
const SUPER = id(101), ADMIN_A = id(102), ADMIN_A1 = id(103), WAITER_A = id(104);
const ADMIN_B = id(105), OUTSIDER = id(106), NEW_USER = id(107);

const run = PG_URL ? describe : describe.skip;

run("database cloud: RLS, ruoli e registro", () => {
  let db: TestDb;

  beforeAll(async () => {
    db = await freshDb();
    const q = (s: string) => db.admin.query(s);
    await q(`insert into auth.users (id) values
      ('${SUPER}'),('${ADMIN_A}'),('${ADMIN_A1}'),('${WAITER_A}'),('${ADMIN_B}'),('${OUTSIDER}'),('${NEW_USER}')`);
    await q(`insert into public.organizations (id, name) values ('${ORG_A}','Oratorio'),('${ORG_B}','Altro cliente')`);
    await q(`insert into public.venues (id, organization_id, name) values
      ('${VENUE_A1}','${ORG_A}','Salone'),('${VENUE_A2}','${ORG_A}','Cortile'),('${VENUE_B1}','${ORG_B}','Sede B')`);
    await q(`insert into public.members (user_id, organization_id, display_name, roles, venue_ids) values
      ('${SUPER}','${ORG_A}','Ambrogio','{SUPER_ADMIN}',null),
      ('${ADMIN_A}','${ORG_A}','Admin A','{ADMIN}',null),
      ('${ADMIN_A1}','${ORG_A}','Admin Salone','{ADMIN}','{${VENUE_A1}}'),
      ('${WAITER_A}','${ORG_A}','Giulia','{WAITER}','{${VENUE_A1}}'),
      ('${ADMIN_B}','${ORG_B}','Admin B','{ADMIN}',null)`);
    await q(`insert into public.devices (venue_id, name, kind) values ('${VENUE_A1}','Cassa 1','PC'),('${VENUE_B1}','Cassa B','PC')`);
  });

  afterAll(async () => {
    await db?.close();
  });

  it("ha la RLS attiva su ogni tabella pubblica e nessuna policy permissiva", async () => {
    const noRls = await db.admin.query(
      `select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(noRls.rows).toEqual([]);
    const permissive = await db.admin.query(
      `select tablename, policyname from pg_policies where schemaname = 'public'
       and (qual = 'true' or with_check = 'true' or 'public' = any(roles) or 'anon' = any(roles))`,
    );
    expect(permissive.rows).toEqual([]);
  });

  it("anon non legge nulla", async () => {
    for (const t of ["organizations", "venues", "members", "audit_log", "devices"]) {
      const r = await attempt(db, { role: "anon" }, `select * from public.${t}`);
      expect(r.code, t).toBe("42501");
    }
  });

  it("il cameriere vede solo il proprio profilo e le proprie sedi", async () => {
    const members = await as(db, { sub: WAITER_A }, "select user_id from public.members");
    expect(members.rows.map((r) => r.user_id)).toEqual([WAITER_A]);
    const venues = await as(db, { sub: WAITER_A }, "select id from public.venues order by id");
    expect(venues.rows.map((r) => r.id)).toEqual([VENUE_A1]);
    expect((await as(db, { sub: WAITER_A }, "select * from public.devices")).rowCount).toBe(0);
    expect((await as(db, { sub: WAITER_A }, "select * from public.audit_log")).rowCount).toBe(0);
  });

  it("i privilegi non arrivano dai metadati dell'utente", async () => {
    const s = { sub: OUTSIDER, aal: "aal2" as const, userMetadata: { role: "SUPER_ADMIN", roles: ["ADMIN"] } };
    expect((await as(db, s, "select * from public.organizations")).rowCount).toBe(0);
    const ins = await attempt(db, s,
      `insert into public.venue_modules (venue_id, module, enabled) values ('${VENUE_A1}','TIPS',true)`);
    expect(ins.code).toBe("42501");
  });

  it("un admin di un altro cliente non vede né scrive i dati di questo", async () => {
    const s = { sub: ADMIN_B, aal: "aal2" as const };
    expect((await as(db, s, `select * from public.venues where organization_id = '${ORG_A}'`)).rowCount).toBe(0);
    expect((await as(db, s, `select * from public.members where organization_id = '${ORG_A}'`)).rowCount).toBe(0);
    expect((await as(db, s, `select * from public.devices where venue_id = '${VENUE_A1}'`)).rowCount).toBe(0);
    const ins = await attempt(db, s,
      `insert into public.members (user_id, organization_id, display_name, roles) values ('${NEW_USER}','${ORG_A}','X','{ADMIN}')`);
    expect(ins.code).toBe("42501");
    const upd = await attempt(db, s, `update public.venues set name = 'preso' where id = '${VENUE_A1}'`);
    expect(upd.rowCount).toBe(0);
  });

  it("le scritture dell'admin richiedono MFA e finiscono nel registro", async () => {
    const sql = `insert into public.venue_modules (venue_id, module, enabled) values ('${VENUE_A1}','PASS',true)`;
    expect((await attempt(db, { sub: ADMIN_A, aal: "aal1" }, sql)).code).toBe("42501");
    expect((await attempt(db, { sub: ADMIN_A, aal: "aal2" }, sql)).code).toBe("ok");
    const row = lastAudit.find((a) => a.entity === "venue_modules");
    expect(row).toMatchObject({ action: "insert", actor_id: ADMIN_A, organization_id: ORG_A, venue_id: VENUE_A1, entity_id: "PASS" });
  });

  it("l'admin crea profili ma non Super Admin e non cambia i propri ruoli", async () => {
    const s = { sub: ADMIN_A, aal: "aal2" as const };
    const ok = await attempt(db, s,
      `insert into public.members (user_id, organization_id, display_name, roles, venue_ids)
       values ('${NEW_USER}','${ORG_A}','Marco','{WAITER}','{${VENUE_A1}}')`);
    expect(ok.code).toBe("ok");
    const sup = await attempt(db, s,
      `insert into public.members (user_id, organization_id, display_name, roles) values ('${NEW_USER}','${ORG_A}','X','{SUPER_ADMIN}')`);
    expect(sup.code).toBe("42501");
    const self = await attempt(db, s,
      `update public.members set roles = '{ADMIN,CASHIER}' where user_id = '${ADMIN_A}'`);
    expect(self.code).toBe("42501");
    const touchSuper = await attempt(db, s,
      `update public.members set active = false where user_id = '${SUPER}'`);
    expect(touchSuper.code).toBe("42501");
    const bySuper = await attempt(db, { sub: SUPER, aal: "aal2" },
      `insert into public.members (user_id, organization_id, display_name, roles) values ('${NEW_USER}','${ORG_A}','Vice','{SUPER_ADMIN}')`);
    expect(bySuper.code).toBe("ok");
  });

  it("l'admin di una sola sede assegna solo la propria sede", async () => {
    const s = { sub: ADMIN_A1, aal: "aal2" as const };
    const chain = await attempt(db, s,
      `insert into public.members (user_id, organization_id, display_name, roles) values ('${NEW_USER}','${ORG_A}','X','{WAITER}')`);
    expect(chain.code).toBe("42501");
    const other = await attempt(db, s,
      `insert into public.members (user_id, organization_id, display_name, roles, venue_ids) values ('${NEW_USER}','${ORG_A}','X','{WAITER}','{${VENUE_A2}}')`);
    expect(other.code).toBe("42501");
    const mine = await attempt(db, s,
      `insert into public.members (user_id, organization_id, display_name, roles, venue_ids) values ('${NEW_USER}','${ORG_A}','X','{WAITER}','{${VENUE_A1}}')`);
    expect(mine.code).toBe("ok");
    const modules = await attempt(db, s,
      `insert into public.venue_modules (venue_id, module, enabled) values ('${VENUE_A2}','TIPS',true)`);
    expect(modules.code).toBe("42501");
  });

  it("le versioni di configurazione sono immutabili e firmate da chi le pubblica", async () => {
    const s = { sub: ADMIN_A, aal: "aal2" as const };
    const forged = await attempt(db, s,
      `insert into public.config_snapshots (venue_id, version, payload, published_by) values ('${VENUE_A1}',1,'{}','${SUPER}')`);
    expect(forged.code).toBe("42501");
    await db.admin.query(
      `insert into public.config_snapshots (venue_id, version, payload, published_by) values ('${VENUE_A1}',1,'{}','${ADMIN_A}')`);
    const upd = await attempt(db, { role: "authenticated", sub: ADMIN_A, aal: "aal2" },
      `update public.config_snapshots set payload = '{"x":1}'`);
    expect(upd.code).toBe("42501");
    await expect(db.admin.query("update public.config_snapshots set payload = '{}'")).rejects.toThrow(/sola aggiunta/);
  });

  it("il registro è in sola aggiunta anche per il superutente", async () => {
    expect(Number((await db.admin.query("select count(*) from public.audit_log")).rows[0].count)).toBeGreaterThan(0);
    await expect(db.admin.query("update public.audit_log set action = 'x'")).rejects.toThrow(/sola aggiunta/);
    await expect(db.admin.query("delete from public.audit_log")).rejects.toThrow(/sola aggiunta/);
    await expect(db.admin.query("truncate public.audit_log")).rejects.toThrow(/sola aggiunta/);
    const direct = await attempt(db, { sub: ADMIN_A, aal: "aal2" },
      `insert into public.audit_log (organization_id, action, entity) values ('${ORG_A}','fake','x')`);
    expect(direct.code).toBe("42501");
  });

  it("l'admin legge il registro della propria organizzazione, non di altre", async () => {
    const mine = await as(db, { sub: ADMIN_A }, "select distinct organization_id from public.audit_log");
    expect(mine.rows.map((r) => r.organization_id)).toEqual([ORG_A]);
    const theirs = await as(db, { sub: ADMIN_B }, `select * from public.audit_log where organization_id = '${ORG_A}'`);
    expect(theirs.rowCount).toBe(0);
  });
});
