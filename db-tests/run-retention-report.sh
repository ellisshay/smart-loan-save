#!/usr/bin/env bash
# Only a throwaway local Postgres socket is accepted. Never run against Cloud.
set -euo pipefail
if [[ ${PGHOST:-} != /tmp/* ]]; then echo 'Set PGHOST to a throwaway local socket under /tmp'; exit 1; fi
ROOT=$(dirname "$(dirname "$(realpath "$0")")")
DB=retention_report_test_$$
psql -U test_owner -d postgres -qc "CREATE DATABASE $DB"
trap 'psql -U test_owner -d postgres -qc "DROP DATABASE IF EXISTS $DB"' EXIT
for f in db-tests/retention-report.shim.sql drizzle/migrations/0018_retention_report.sql db-tests/retention-report.test.sql; do
  psql -U test_owner -d "$DB" -q -v ON_ERROR_STOP=1 -f "$ROOT/$f"
done
