#!/usr/bin/env bash
# Only a throwaway local Postgres socket is accepted. Never run against Cloud.
set -euo pipefail
if [[ ${PGHOST:-} != /tmp/* ]]; then echo 'Set PGHOST to a throwaway local socket under /tmp'; exit 1; fi
ROOT=$(dirname "$(dirname "$(realpath "$0")")")
DB=selected_security_test_$$
psql -U test_owner -d postgres -qc "CREATE DATABASE $DB"
trap 'psql -U test_owner -d postgres -qc "DROP DATABASE IF EXISTS $DB"' EXIT
psql -U test_owner -d "$DB" -q -v ON_ERROR_STOP=1 -f "$ROOT/db-tests/selected-security.shim.sql"
psql -U test_owner -d "$DB" -q -v ON_ERROR_STOP=1 -f "$ROOT/drizzle/migrations/0008_selected_security_access_rules.sql"
psql -U test_owner -d "$DB" -q -v ON_ERROR_STOP=1 -f "$ROOT/db-tests/selected-security.test.sql"