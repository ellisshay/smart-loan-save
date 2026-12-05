#!/usr/bin/env bash
# Runs the contact_messages migration and its access tests on a throwaway LOCAL Postgres, with dummy data.
# Usage: PGHOST=<socket dir> PGPORT=<port> db-tests/run-contact-messages.sh   (never the real project)
set -euo pipefail
cd "$(dirname "$0")/.."
DB=em_contact_test_$$
psql -U postgres -qc "create database $DB" >/dev/null
trap 'psql -U postgres -qc "drop database if exists $DB" >/dev/null' EXIT
psql -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 -f db-tests/contact-messages.shim.sql >/dev/null
for i in 1 2; do  # twice: the migration must be safe to rerun
  psql -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 -f supabase/migrations/20261205120000_contact_messages.sql 2>/dev/null
done
psql -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 -f db-tests/contact-messages.test.sql 2>&1 | sed 's/^psql:[^ ]* //'
