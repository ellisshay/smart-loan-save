#!/usr/bin/env bash
# Only a throwaway local Postgres socket is accepted. Never run against Cloud.
set -euo pipefail
if [[ ${PGHOST:-} != /tmp/* ]]; then echo 'Set PGHOST to a throwaway local socket under /tmp'; exit 1; fi
ROOT=$(dirname "$(dirname "$(realpath "$0")")")
DB=advisor_case_documents_test_$$
psql -U test_owner -d postgres -qc "CREATE DATABASE $DB"
trap 'psql -U test_owner -d postgres -qc "DROP DATABASE IF EXISTS $DB"' EXIT
psql -U test_owner -d "$DB" -q -v ON_ERROR_STOP=1 -f "$ROOT/db-tests/advisor-case-documents.shim.sql"
psql -U test_owner -d "$DB" -q -v ON_ERROR_STOP=1 -f "$ROOT/drizzle/migrations/0009_harden_advisor_access_and_credits.sql"
psql -U test_owner -d "$DB" -q -v ON_ERROR_STOP=1 -f "$ROOT/drizzle/migrations/0016_advisor_assigned_case_documents.sql"
psql -U test_owner -d "$DB" -q -v ON_ERROR_STOP=1 -f "$ROOT/db-tests/advisor-case-documents.test.sql"
