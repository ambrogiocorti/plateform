#!/usr/bin/env bash
# Prova completa backup → ripristino su Postgres locale (CI e sviluppo).
# PLATEFORM_TEST_PG = superutente di un Postgres vuoto (es. postgres://postgres@localhost:5432/postgres)
set -euo pipefail
: "${PLATEFORM_TEST_PG:?manca PLATEFORM_TEST_PG}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
src="plateform_rehearse_src_$$"; dst="plateform_rehearse_dst_$$"
base="${PLATEFORM_TEST_PG%/*}"
psql "$PLATEFORM_TEST_PG" -q -c "create database $src" -c "create database $dst"
cleanup() { psql "$PLATEFORM_TEST_PG" -q -c "drop database if exists $src with (force)" -c "drop database if exists $dst with (force)"; rm -rf "$WORK"; }
trap cleanup EXIT

# Origine: schema + dati realistici (organizzazione, sedi, profili, moduli, registro).
psql "$base/$src" -q -v ON_ERROR_STOP=1 -f "$ROOT/supabase/tests/stub_auth.sql"
for m in "$ROOT"/supabase/migrations/*.sql; do psql "$base/$src" -q -v ON_ERROR_STOP=1 -f "$m"; done
psql "$base/$src" -q -v ON_ERROR_STOP=1 <<'SQL'
insert into auth.users (id, email) select gen_random_uuid(), 'utente'||g||'@esempio.it' from generate_series(1, 40) g;
insert into public.organizations (id, name) values ('00000000-0000-4000-8000-000000000001', 'Oratorio');
insert into public.venues (organization_id, name) values ('00000000-0000-4000-8000-000000000001', 'Salone');
insert into public.members (user_id, organization_id, display_name, roles)
  select id, '00000000-0000-4000-8000-000000000001', email, '{WAITER}' from auth.users;
insert into public.venue_modules (venue_id, module, enabled)
  select v.id, m, true from public.venues v, unnest(enum_range(null::public.module_key)) m;
SQL

age-keygen -o "$WORK/key.txt" 2> /dev/null
recipient="$(grep -o 'age1[0-9a-z]*' "$WORK/key.txt")"
SUPABASE_DB_URL="$base/$src" AGE_RECIPIENTS="$recipient" AUTH_TABLES="auth.users" OUT_DIR="$WORK/out" bash "$ROOT/tools/backup/backup.sh"
archive="$(ls "$WORK"/out/*.tar.age)"
TARGET_DB_URL="$base/$dst" AGE_IDENTITY="$WORK/key.txt" STUB_AUTH=1 bash "$ROOT/tools/backup/restore.sh" "$archive"

# Il registro ripristinato resta in sola aggiunta.
if psql "$base/$dst" -q -c "delete from public.audit_log" 2> /dev/null; then
  echo "ERRORE: il registro ripristinato si può cancellare"; exit 1
fi
echo "Prova di ripristino riuscita."
