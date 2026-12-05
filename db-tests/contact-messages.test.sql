-- Local test only (db-tests/run-contact-messages.sh), never the real project.
\set ON_ERROR_STOP 1
-- service role (the function) writes
set role service_role;
insert into public.contact_messages (request_id, name, phone, email, message) values ('11111111-2222-4333-8444-555555555555','בדיקה דמה','0500000000','test@example.com','הודעת בדיקה');
do $$ begin
  insert into public.contact_messages (request_id, name, phone, email, message) values ('11111111-2222-4333-8444-555555555555','בדיקה דמה','0500000000','test@example.com','שוב');
  raise exception 'FAIL: duplicate request_id accepted';
exception when unique_violation then raise notice 'ok: duplicate request_id rejected (23505)';
end $$;
do $$ begin
  insert into public.contact_messages (request_id, name, phone, email, message) values (gen_random_uuid(),'x','12','a@b.c','m');
  raise exception 'FAIL: bad values accepted';
exception when check_violation then raise notice 'ok: checks reject short name / bad phone';
end $$;
update public.contact_messages set notify_status='failed', notify_attempts=1, last_error='provider_failed';
reset role;

-- anon: no read, no write
set role anon;
do $$ begin perform 1 from public.contact_messages; raise exception 'FAIL: anon can read';
exception when insufficient_privilege then raise notice 'ok: anon cannot read'; end $$;
do $$ begin insert into public.contact_messages (request_id, name, phone, email, message) values (gen_random_uuid(),'אנון','0500000001','a@example.com','x1');
  raise exception 'FAIL: anon can insert';
exception when insufficient_privilege then raise notice 'ok: anon cannot insert'; end $$;
reset role;

-- signed in, not admin: sees nothing, cannot write
set role authenticated; set request.jwt.claim.sub = 'bbbbbbbb-0000-4000-8000-000000000002';
do $$ declare n int; begin select count(*) into n from public.contact_messages; if n <> 0 then raise exception 'FAIL: user sees % rows', n; end if; raise notice 'ok: regular user sees 0 rows'; end $$;
do $$ begin insert into public.contact_messages (request_id, name, phone, email, message) values (gen_random_uuid(),'משתמש','0500000002','u@example.com','x2');
  raise exception 'FAIL: user can insert';
exception when insufficient_privilege then raise notice 'ok: user cannot insert'; end $$;
do $$ declare n int; begin update public.contact_messages set message='changed'; get diagnostics n = row_count; raise exception 'FAIL: user update ran (% rows)', n;
exception when insufficient_privilege then raise notice 'ok: user cannot update'; end $$;
reset role;

-- admin: reads, still cannot write
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare n int; s text; begin select count(*), max(notify_status) into n, s from public.contact_messages;
  if n <> 1 or s <> 'failed' then raise exception 'FAIL: admin sees % rows, status %', n, s; end if;
  raise notice 'ok: admin sees the saved message, status failed (email failure kept the row)'; end $$;
do $$ begin delete from public.contact_messages; raise exception 'FAIL: admin can delete from the browser';
exception when insufficient_privilege then raise notice 'ok: admin cannot delete from the browser'; end $$;
reset role;

-- Notification claim (20261205140000): only one caller can send, and only the server may call it.
set role service_role;
insert into public.contact_messages (request_id, name, phone, email, message) values ('22222222-2222-4333-8444-555555555555','בדיקה דמה','0500000009','test@example.com','בדיקת תפיסה');
do $$ declare rid uuid; a int; b int; c int; begin
  select id into rid from public.contact_messages where request_id = '22222222-2222-4333-8444-555555555555';
  a := public.claim_contact_notify(rid); b := public.claim_contact_notify(rid);
  if a is distinct from 1 or b is not null then raise exception 'FAIL: claim gave % then %', a, b; end if;
  raise notice 'ok: first claim wins (attempt 1), second gets nothing while sending';
  update public.contact_messages set notify_claimed_at = now() - interval '6 minutes' where id = rid;
  c := public.claim_contact_notify(rid);
  if c is distinct from 2 then raise exception 'FAIL: stale claim not retaken (%)', c; end if;
  raise notice 'ok: a claim older than 5 minutes (crashed request) can be taken again';
  update public.contact_messages set notify_status = 'sent' where id = rid;
  if public.claim_contact_notify(rid) is not null then raise exception 'FAIL: claimed after sent'; end if;
  update public.contact_messages set notify_status = 'failed', notify_attempts = 5 where id = rid;
  if public.claim_contact_notify(rid) is not null then raise exception 'FAIL: claimed after 5 attempts'; end if;
  update public.contact_messages set notify_status = 'failed', notify_attempts = 1 where id = rid;
  if public.claim_contact_notify(rid) is distinct from 2 then raise exception 'FAIL: failed email not retried'; end if;
  raise notice 'ok: no claim after sent or after 5 attempts; a failed email is claimed again';
end $$;
do $$ begin update public.contact_messages set notify_status = 'bogus'; raise exception 'FAIL: bad status accepted';
exception when check_violation then raise notice 'ok: notify_status check still enforced'; end $$;
reset role;
set role anon;
do $$ begin perform public.claim_contact_notify(gen_random_uuid()); raise exception 'FAIL: anon can claim';
exception when insufficient_privilege then raise notice 'ok: anon cannot call the claim'; end $$;
reset role;
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin perform public.claim_contact_notify(gen_random_uuid()); raise exception 'FAIL: signed-in user can claim';
exception when insufficient_privilege then raise notice 'ok: signed-in users (even admin) cannot call the claim'; end $$;
reset role;
