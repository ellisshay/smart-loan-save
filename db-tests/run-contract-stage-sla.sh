#!/usr/bin/env bash
# Only a throwaway local Postgres socket is accepted. Never run against Cloud.
set -euo pipefail
if [[ ${PGHOST:-} != /tmp/* ]]; then echo 'Set PGHOST to a throwaway local socket under /tmp'; exit 1; fi
ROOT=$(dirname "$(dirname "$(realpath "$0")")")
DB=contract_stage_sla_test_$$
psql -U test_owner -d postgres -qc "CREATE DATABASE $DB"
trap 'psql -U test_owner -d postgres -qc "DROP DATABASE IF EXISTS $DB"' EXIT
psql -U test_owner -d "$DB" -q -v ON_ERROR_STOP=1 -f "$ROOT/db-tests/contract-stage-sla.shim.sql"
# Current production definition first, then the change under test.
psql -U test_owner -d "$DB" -q -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261006173500_launch_ready_sla.sql"
psql -U test_owner -d "$DB" -q -v ON_ERROR_STOP=1 -f "$ROOT/drizzle/migrations/0015_contract_stage_required_docs.sql"
psql -U test_owner -d "$DB" -q -v ON_ERROR_STOP=1 -f "$ROOT/db-tests/contract-stage-sla.test.sql"
