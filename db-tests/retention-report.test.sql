\set ON_ERROR_STOP 1
CREATE FUNCTION public.assert_true(ok boolean, label text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL: %', label; END IF; RAISE NOTICE 'PASS: %', label; END $$;
GRANT EXECUTE ON FUNCTION public.assert_true(boolean, text) TO authenticated;

-- "Today" is fixed so the test does not depend on the clock.
INSERT INTO public.user_roles VALUES ('00000000-0000-4000-8000-0000000000ad', 'admin');
INSERT INTO public.cases(id, user_id, status, payment_succeeded, intake_complete, updated_at) VALUES
  ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','ClosedWon', true, true, '2019-01-01'),         -- closed 8y ago: due
  ('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002','ClosedLost', true, true, '2024-01-01'),        -- closed 3y ago: not due
  ('10000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000003','Draft', false, false, '2025-06-01'),          -- idle 19 months: due
  ('10000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000004','Draft', false, false, '2026-06-01'),          -- idle 7 months: not due
  ('10000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000005','WaitingForDocs', true, true, '2015-01-01'),   -- paid, open: never due
  ('10000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000006','ClosedWon', true, true, '2018-01-01'),         -- due, but legal hold
  ('10000000-0000-4000-8000-000000000007','00000000-0000-4000-8000-000000000007','WaitingForPayment', false, true, '2024-01-01'); -- submitted, unpaid: not a draft
INSERT INTO public.case_documents(case_id, file_path) VALUES
  ('10000000-0000-4000-8000-000000000001','u1/c1/id.pdf'),
  ('10000000-0000-4000-8000-000000000002','u2/c2/id.pdf'),
  ('10000000-0000-4000-8000-000000000005','u5/c5/id.pdf');
INSERT INTO public.privacy_requests VALUES ('00000000-0000-4000-8000-000000000006', true), ('00000000-0000-4000-8000-000000000001', false);
INSERT INTO public.audit_log(case_id, created_at) VALUES (NULL, '2018-01-01'), (NULL, '2022-01-01');

SET ROLE authenticated;
SET request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000ad';
CREATE TEMP TABLE r AS SELECT * FROM public.retention_report('2027-01-01');
SELECT public.assert_true((SELECT count(*) FROM r WHERE rule = 'closed_case' AND object_type = 'case' AND NOT held) = 1, 'closed case past 7 years is reported');
SELECT public.assert_true((SELECT file_path FROM r WHERE rule = 'closed_case' AND object_type = 'document') = 'u1/c1/id.pdf', 'its document is reported with the file path');
SELECT public.assert_true(NOT EXISTS (SELECT 1 FROM r WHERE case_id = '10000000-0000-4000-8000-000000000002'), 'case closed 3 years ago is not reported');
SELECT public.assert_true((SELECT count(*) FROM r WHERE rule = 'stale_draft') = 1 AND EXISTS (SELECT 1 FROM r WHERE rule = 'stale_draft' AND case_id = '10000000-0000-4000-8000-000000000003'), 'only the draft idle over 12 months is reported');
SELECT public.assert_true(NOT EXISTS (SELECT 1 FROM r WHERE case_id IN ('10000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000007')), 'paid open case and submitted case are never reported');
SELECT public.assert_true((SELECT held FROM r WHERE case_id = '10000000-0000-4000-8000-000000000006' AND object_type = 'case'), 'case under legal hold is marked held');
SELECT public.assert_true((SELECT count(*) FROM r WHERE rule = 'audit_log') = 1, 'only audit entries older than 7 years are reported');
RESET ROLE;
SELECT public.assert_true((SELECT count(*) FROM public.cases) = 7 AND (SELECT count(*) FROM public.case_documents) = 3 AND (SELECT count(*) FROM public.audit_log) = 2, 'report deleted nothing');

SET ROLE authenticated;
SET request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
DO $$ BEGIN
  PERFORM * FROM public.retention_report();
  RAISE EXCEPTION 'FAIL: non-admin ran the report';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS: non-admin cannot run the report';
END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN
  PERFORM * FROM public.retention_report();
  RAISE EXCEPTION 'FAIL: anonymous ran the report';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS: anonymous cannot run the report';
END $$;
RESET ROLE;
