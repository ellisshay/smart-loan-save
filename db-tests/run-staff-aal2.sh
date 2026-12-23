#!/usr/bin/env bash
# Only a throwaway local Postgres socket is accepted. Never run against Cloud.
set -euo pipefail
if [[ ${PGHOST:-} != /tmp/* ]]; then echo 'Set PGHOST to a throwaway local socket under /tmp'; exit 1; fi
ROOT=$(dirname "$(dirname "$(realpath "$0")")")
DB=staff_aal2_test_$$
psql -U test_owner -d postgres -qc "CREATE DATABASE $DB"
trap 'psql -U test_owner -d postgres -qc "DROP DATABASE IF EXISTS $DB"' EXIT
for f in db-tests/advisor-case-documents.shim.sql drizzle/migrations/0009_harden_advisor_access_and_credits.sql \
         drizzle/migrations/0016_advisor_assigned_case_documents.sql drizzle/manual/staff_require_aal2.sql \
         db-tests/staff-aal2.test.sql; do
  psql -U test_owner -d "$DB" -q -v ON_ERROR_STOP=1 -f "$ROOT/$f"
done
