#!/usr/bin/env bash
# Ripristino di un backup cifrato su un database vuoto con le migrazioni del repo.
#
# Uso: restore.sh <file.tar.age>
# Variabili:
#   TARGET_DB_URL    database di destinazione (nuovo progetto Supabase o Postgres di prova)
#   AGE_IDENTITY     file con la chiave privata age
#   APPLY_MIGRATIONS 1 = applica supabase/migrations prima dei dati (default 1)
#   STUB_AUTH        1 = crea lo stub di Supabase Auth (solo Postgres di prova, mai Supabase)
set -euo pipefail

ARCHIVE="${1:?file .tar.age mancante}"
: "${TARGET_DB_URL:?manca TARGET_DB_URL}"
: "${AGE_IDENTITY:?manca AGE_IDENTITY}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
start=$(date +%s)

age -d -i "$AGE_IDENTITY" "$ARCHIVE" | tar -C "$WORK" -xf -

# Le impronte devono coincidere con quelle del manifest.
python3 - "$WORK" <<'PY'
import hashlib, json, os, sys
work = sys.argv[1]
manifest = json.load(open(os.path.join(work, "manifest.json")))
for name, digest in manifest["sha256"].items():
    actual = hashlib.sha256(open(os.path.join(work, name), "rb").read()).hexdigest()
    if actual != digest:
        sys.exit(f"impronta diversa per {name}")
print("impronte ok")
PY

if [ "${STUB_AUTH:-0}" = "1" ]; then psql "$TARGET_DB_URL" -q -v ON_ERROR_STOP=1 -f "$ROOT/supabase/tests/stub_auth.sql"; fi
if [ "${APPLY_MIGRATIONS:-1}" = "1" ]; then
  for m in "$ROOT"/supabase/migrations/*.sql; do psql "$TARGET_DB_URL" -q -v ON_ERROR_STOP=1 -f "$m"; done
fi

# I dati entrano con trigger e vincoli sospesi (ordine libero, audit già presente nel dump).
restore_data() {
  pg_restore --list "$1" > "$WORK/list.txt"
  pg_restore -f "$WORK/data.sql" --data-only --no-owner --no-privileges -L "$WORK/list.txt" "$1"
  { echo "set session_replication_role = replica;"; cat "$WORK/data.sql"; } | psql "$TARGET_DB_URL" -q -v ON_ERROR_STOP=1 > /dev/null
}
# Con lo stub (Postgres di prova) le tabelle di Auth non hanno le colonne vere di Supabase:
# si ripristina solo public (i vincoli verso auth.users sono sospesi in modalità replica).
if [ -f "$WORK/auth.dump" ] && [ "${STUB_AUTH:-0}" != "1" ]; then restore_data "$WORK/auth.dump"; fi
restore_data "$WORK/public.dump"

# Confronto dei conteggi.
python3 - "$WORK" "$TARGET_DB_URL" <<'PY'
import json, os, subprocess, sys
work, url = sys.argv[1], sys.argv[2]
counts = json.load(open(os.path.join(work, "manifest.json")))["counts"]
bad = []
for table, expected in counts.items():
    got = int(subprocess.check_output(["psql", url, "-tAc", f"select count(*) from {table}"]).strip())
    if got != expected:
        bad.append(f"{table}: attese {expected}, trovate {got}")
if bad:
    sys.exit("conteggi diversi:\n" + "\n".join(bad))
print(f"conteggi ok su {len(counts)} tabelle")
PY
echo "Ripristino completato in $(( $(date +%s) - start )) s"
