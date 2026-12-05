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
  psql -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 -f supabase/migrations/20261205140000_contact_messages_notify_claim.sql 2>/dev/null
done
psql -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 -f db-tests/contact-messages.test.sql 2>&1 | sed 's/^psql:[^ ]* //'

# Two real sessions claim the same row at once. Session A holds its claim open for 2 seconds;
# session B must wait for the row lock, recheck the condition and get nothing.
RID=$(psql -U postgres -d "$DB" -qAtc "insert into public.contact_messages (request_id, name, phone, email, message) values (gen_random_uuid(),'בדיקה דמה','0500000010','test@example.com','מקביליות') returning id")
A=$(mktemp); B=$(mktemp)
psql -U postgres -d "$DB" -qAt -c "set role service_role" -c "begin" -c "select coalesce(public.claim_contact_notify('$RID')::text,'none')" -c "select pg_sleep(2)" -c "commit" > "$A" &
sleep 0.5
psql -U postgres -d "$DB" -qAt -c "set role service_role" -c "select coalesce(public.claim_contact_notify('$RID')::text,'none')" > "$B"
wait
a=$(grep -E '^(none|[0-9]+)$' "$A" | head -1); b=$(grep -E '^(none|[0-9]+)$' "$B" | head -1); rm -f "$A" "$B"
if [ "$a" = "1" ] && [ "$b" = "none" ]; then echo "NOTICE:  ok: concurrent claim: session A got attempt 1, session B got nothing after the lock"
else echo "FAIL: concurrent claim gave A=$a B=$b"; exit 1; fi

