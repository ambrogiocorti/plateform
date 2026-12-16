#!/usr/bin/env bash
# Backup cifrato del database cloud (prompt v2 §14.3). Gratuito: gira su GitHub Actions.
#
# Variabili:
#   SUPABASE_DB_URL   stringa di connessione Postgres (segreto, mai nel repo)
#   AGE_RECIPIENTS    chiavi pubbliche age separate da spazi (Ambrogio + prova di ripristino)
#   OUT_DIR           cartella di uscita (default ./backup-out)
#
# Produce: plateform-<data>.tar.age (dump cifrato) e plateform-<data>.manifest.json
# (conteggi righe e impronte, in chiaro, senza dati personali).
set -euo pipefail

: "${SUPABASE_DB_URL:?manca SUPABASE_DB_URL}"
: "${AGE_RECIPIENTS:?manca AGE_RECIPIENTS}"
OUT_DIR="${OUT_DIR:-./backup-out}"
STAMP="$(date -u +%Y-%m-%dT%H%MZ)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$OUT_DIR"

# Tabelle dati: tutto lo schema public + gli utenti di Supabase Auth, se presenti.
AUTH_TABLES="${AUTH_TABLES:-auth.users auth.identities auth.mfa_factors storage.buckets storage.objects}"
existing=()
for t in $AUTH_TABLES; do
  if [ "$(psql "$SUPABASE_DB_URL" -tAc "select to_regclass('$t') is not null")" = "t" ]; then existing+=("--table=$t"); fi
done

# 1) Struttura (per confronto: il ripristino usa le migrazioni del repo).
pg_dump "$SUPABASE_DB_URL" --schema-only --no-owner --no-privileges --schema=public --schema=private -f "$WORK/schema.sql"
# 2) Dati di public.
pg_dump "$SUPABASE_DB_URL" --data-only --no-owner --no-privileges --schema=public -Fc -f "$WORK/public.dump"
# 3) Dati di Auth e Storage (metadati).
if [ ${#existing[@]} -gt 0 ]; then
  pg_dump "$SUPABASE_DB_URL" --data-only --no-owner --no-privileges "${existing[@]}" -Fc -f "$WORK/auth.dump"
fi

# Verifica d'integrità: i dump si rileggono.
for f in "$WORK"/*.dump; do pg_restore --list "$f" > /dev/null; done

# Conteggi per la prova di ripristino.
psql "$SUPABASE_DB_URL" -tA -F, -c "
  select table_schema||'.'||table_name from information_schema.tables
  where table_schema = 'public' and table_type = 'BASE TABLE' order by 1" > "$WORK/tables.txt"
{
  echo '{'
  echo "  \"createdAt\": \"$STAMP\","
  echo '  "counts": {'
  first=1
  while read -r t; do
    [ -z "$t" ] && continue
    n="$(psql "$SUPABASE_DB_URL" -tAc "select count(*) from $t")"
    [ $first -eq 1 ] || echo ','
    printf '    "%s": %s' "$t" "$n"
    first=0
  done < "$WORK/tables.txt"
  echo
  echo '  },'
  echo "  \"sha256\": {"
  first=1
  for f in "$WORK"/schema.sql "$WORK"/*.dump; do
    [ $first -eq 1 ] || echo ','
    printf '    "%s": "%s"' "$(basename "$f")" "$(sha256sum "$f" | cut -d' ' -f1)"
    first=0
  done
  echo
  echo '  }'
  echo '}'
} > "$WORK/manifest.json"

# Cifratura: senza una delle chiavi private nessuno legge il backup.
recipients=()
for r in $AGE_RECIPIENTS; do recipients+=("-r" "$r"); done
tar -C "$WORK" -cf - schema.sql manifest.json $(cd "$WORK" && ls *.dump) | age "${recipients[@]}" -o "$OUT_DIR/plateform-$STAMP.tar.age"
cp "$WORK/manifest.json" "$OUT_DIR/plateform-$STAMP.manifest.json"
echo "Backup pronto: $OUT_DIR/plateform-$STAMP.tar.age"
