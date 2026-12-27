#!/usr/bin/env bash
# Backup PostgreSQL lalu restore ke database sementara dan bandingkan checksum data.
# Butuh: docker + python3. Default menargetkan Postgres dev lokal.
set -euo pipefail

DATABASE_URL="${DATABASE_URL:-postgres://jualinaja:jualinaja@localhost:5432/jualinaja}"
IMAGE="${POSTGRES_DOCKER_IMAGE:-postgres:17-alpine}"
BACKUP_FILE="${BACKUP_FILE:-$(mktemp "${TMPDIR:-/tmp}/jualinaja-backup.XXXXXX.dump")}"
KEEP_BACKUP="${KEEP_BACKUP:-0}"
DRILL_DB="${DRILL_DB:-jualinaja_restore_drill_$$}"

if ! command -v docker >/dev/null 2>&1; then
  echo "docker tidak ditemukan" >&2
  exit 1
fi
if ! command -v python3 >/dev/null 2>&1; then
  echo "python3 tidak ditemukan" >&2
  exit 1
fi

eval "$(python3 - "$DATABASE_URL" <<'PY'
import shlex
import sys
import urllib.parse

url = urllib.parse.urlparse(sys.argv[1])
print(f"PGHOST={shlex.quote(url.hostname or 'localhost')}")
print(f"PGPORT={shlex.quote(str(url.port or 5432))}")
print(f"PGUSER={shlex.quote(urllib.parse.unquote(url.username or 'postgres'))}")
print(f"PGPASSWORD={shlex.quote(urllib.parse.unquote(url.password or ''))}")
print(f"PGDATABASE={shlex.quote(url.path.lstrip('/') or 'postgres')}")
PY
)"

psql_admin() {
  local db="$1"
  shift
  docker run --rm -i --network host -e PGPASSWORD="$PGPASSWORD" "$IMAGE" \
    psql -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$db" -v ON_ERROR_STOP=1 -At "$@"
}

drop_drill() {
  psql_admin postgres -c "DROP DATABASE IF EXISTS \"$DRILL_DB\";" >/dev/null 2>&1 || true
}

cleanup() {
  drop_drill
  if [ "$KEEP_BACKUP" != "1" ]; then
    rm -f "$BACKUP_FILE"
  fi
}
trap cleanup EXIT

echo "Backup $PGDATABASE dari $PGHOST:$PGPORT ..."
docker run --rm --network host -e PGPASSWORD="$PGPASSWORD" "$IMAGE" \
  pg_dump -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDATABASE" \
  --format=custom --no-owner --no-privileges > "$BACKUP_FILE"
echo "Backup dibuat: $BACKUP_FILE ($(wc -c < "$BACKUP_FILE" | tr -d ' ') byte)"

drop_drill
psql_admin postgres -c "CREATE DATABASE \"$DRILL_DB\";" >/dev/null
echo "Restore ke database drill $DRILL_DB ..."
docker run --rm -i --network host -e PGPASSWORD="$PGPASSWORD" "$IMAGE" \
  pg_restore -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$DRILL_DB" \
  --no-owner --no-privileges < "$BACKUP_FILE"

FINGERPRINT_SQL="$(cat <<'SQL'
CREATE OR REPLACE FUNCTION pg_temp.tbl_hash(sch text, tbl text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE h text;
BEGIN
  EXECUTE format('SELECT md5(coalesce(string_agg(x::text, E''\n'' ORDER BY x::text), '''')) FROM %I.%I x', sch, tbl) INTO h;
  RETURN h;
END $$;
SELECT schemaname || '.' || tablename || ':' || pg_temp.tbl_hash(schemaname, tablename)
FROM pg_tables
WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
ORDER BY schemaname, tablename;
SQL
)"

fingerprint() {
  local db="$1"
  printf '%s\n' "$FINGERPRINT_SQL" | docker run --rm -i --network host -e PGPASSWORD="$PGPASSWORD" "$IMAGE" \
    psql -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$db" -v ON_ERROR_STOP=1 -At -f - \
    | sha256sum | cut -d' ' -f1
}

BEFORE="$(fingerprint "$PGDATABASE")"
AFTER="$(fingerprint "$DRILL_DB")"
echo "Checksum sumber:  $BEFORE"
echo "Checksum restore: $AFTER"

if [ "$BEFORE" != "$AFTER" ]; then
  echo "GAGAL: data hasil restore berbeda dengan sumber" >&2
  exit 1
fi

echo "OK: restore identik (checksum sama)."
if [ "$KEEP_BACKUP" = "1" ]; then
  echo "Backup disimpan di $BACKUP_FILE"
fi
