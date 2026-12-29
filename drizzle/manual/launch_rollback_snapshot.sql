-- READ ONLY. Run on the LIVE database right before the launch migration
-- (supabase/migrations/20261224120000_launch_payments_reminders_sla.sql), after the backup.
--
-- It writes the rollback script for that one migration, from the database as it is now:
-- every function and trigger the launch migration replaces is captured with its current definition,
-- and every one it adds is dropped. Nothing here changes the database.
--
-- Save the result as launch_rollback_<date>.sql, in order (column "step"), next to the backup.
-- To roll back, run the saved statements as one transaction (they start with BEGIN and end with COMMIT).
--
-- Deliberately NOT undone by the rollback:
--   * The new tables (payment_attempts, quick_result_requests, balance_report_analyses, case_reminders,
--     reminder_optouts) and the column cases.intake_completed_at. They stay, with whatever they hold.
--     The site code treats them as optional, and dropping them would lose payment records.
--   * The schedule 'send-nudges-every-30min' (simulated WhatsApp reminders). It stays off.
--   * Tighter EXECUTE grants on replaced functions. They stay tighter.
-- For anything beyond this, restore from the backup.
with objects(kind, sig, tbl, name) as (
  values
    ('function', 'public.required_mortgage_docs_ready(uuid,public.case_type,jsonb)', null, null),
    ('function', 'public.required_mortgage_docs_ready(uuid)', null, null),
    ('function', 'public.admin_mark_payment(uuid,text,text,numeric)', null, null),
    ('function', 'public.admin_mark_payment(uuid,text)', null, null),
    ('function', 'public.admin_release_payment_page(uuid,text)', null, null),
    ('function', 'public.recheck_case_after_document_change()', null, null),
    ('function', 'public.stamp_intake_completed()', null, null),
    ('trigger', null, 'public.cases', 'trg_stamp_intake_completed'),
    ('trigger', null, 'public.case_documents', 'trg_recheck_case_after_document_change')
),
fn as (
  select o.sig, to_regprocedure(o.sig) as oid from objects o where o.kind = 'function'
),
tg as (
  select o.tbl, o.name, t.oid
  from objects o
  left join pg_trigger t on t.tgname = o.name and t.tgrelid = to_regclass(o.tbl) and not t.tgisinternal
  where o.kind = 'trigger'
),
steps(step, stmt) as (
  select 0, '-- Rollback of 20261224120000_launch_payments_reminders_sla, captured ' || now()::text || ' on ' || current_database()
  union all select 1, 'BEGIN;'
  -- triggers first, so the functions they use can be replaced or dropped
  union all select 10, format('DROP TRIGGER IF EXISTS %I ON %s;', name, tbl) from tg
  -- functions that existed before: their current definition
  union all select 20, pg_get_functiondef(oid) || ';' from fn where oid is not null
  -- functions the launch migration adds
  union all select 30, format('DROP FUNCTION IF EXISTS %s;', sig) from fn where oid is null
  -- triggers that existed before: recreated as they are now
  union all select 40, pg_get_triggerdef(oid) || ';' from tg where oid is not null
  union all select 99, 'COMMIT;'
)
select step, stmt from steps order by step, stmt;
