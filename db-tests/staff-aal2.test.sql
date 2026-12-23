\set ON_ERROR_STOP 1
-- After 0017, staff rights need a session verified with a second factor (aal2). Customers are unaffected.
CREATE FUNCTION public.assert_true(ok boolean, label text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL: %', label; END IF; RAISE NOTICE 'PASS: %', label; END $$;
GRANT EXECUTE ON FUNCTION public.assert_true(boolean, text) TO authenticated;

INSERT INTO public.user_roles VALUES
  ('00000000-0000-4000-8000-00000000000a','mortgage_advisor'),
  ('00000000-0000-4000-8000-0000000000ad','admin'),
  ('00000000-0000-4000-8000-000000000001','user');
INSERT INTO public.cases VALUES ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-00000000000a');
INSERT INTO public.case_documents(case_id, file_path) VALUES ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000001/a.pdf');
INSERT INTO storage.objects(bucket_id, name) VALUES ('case-documents','00000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000001/a.pdf');

SET ROLE authenticated;
SET request.jwt.claim.role = 'authenticated';

-- Password only (aal1).
SET request.jwt.claims = '{"aal":"aal1"}';
SET request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000ad';
SELECT public.assert_true(NOT public.is_admin(), 'admin without second factor is not admin');
SELECT public.assert_true((SELECT count(*) FROM public.case_documents) = 0 AND (SELECT count(*) FROM storage.objects) = 0, 'admin without second factor reads no customer documents');
SELECT public.assert_true((SELECT count(*) FROM public.user_roles WHERE user_id = auth.uid()) = 1, 'admin can still read own role row (needed to reach enrollment)');
SET request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000a';
SELECT public.assert_true(NOT public.is_active_case_staff() AND NOT public.can_manage_case('10000000-0000-4000-8000-000000000001'), 'advisor without second factor manages no case');
SELECT public.assert_true((SELECT count(*) FROM public.cases) = 0 AND (SELECT count(*) FROM storage.objects) = 0, 'advisor without second factor sees no case and no file');
SET request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
SELECT public.assert_true(public.has_role(auth.uid(), 'user'), 'customer role works without second factor');
SELECT public.assert_true((SELECT count(*) FROM public.cases) = 1 AND (SELECT count(*) FROM public.case_documents) = 1 AND (SELECT count(*) FROM storage.objects) = 1, 'customer keeps access to own case without second factor');
-- No claims at all behaves like aal1.
SET request.jwt.claims = '';
SET request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000ad';
SELECT public.assert_true(NOT public.is_admin(), 'admin with no aal claim is not admin');

-- Verified with a second factor (aal2).
SET request.jwt.claims = '{"aal":"aal2"}';
SELECT public.assert_true(public.is_admin(), 'admin with second factor is admin');
SELECT public.assert_true((SELECT count(*) FROM public.case_documents) = 1, 'admin with second factor reads documents');
SELECT public.assert_true(public.has_role('00000000-0000-4000-8000-00000000000a', 'mortgage_advisor'), 'verified admin can check another user''s role');
SET request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000a';
SELECT public.assert_true(public.can_manage_case('10000000-0000-4000-8000-000000000001'), 'advisor with second factor manages the assigned case');
SELECT public.assert_true((SELECT count(*) FROM public.cases) = 1 AND (SELECT count(*) FROM storage.objects) = 1, 'advisor with second factor sees the assigned case and file');
SELECT public.assert_true(NOT public.is_admin(), 'advisor with second factor is still not admin');
SET request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
SELECT public.assert_true(NOT public.has_role('00000000-0000-4000-8000-0000000000ad', 'admin'), 'customer cannot learn another user''s role even at aal2');

-- Service role unchanged.
RESET ROLE;
SET request.jwt.claims = '';
SET request.jwt.claim.role = 'service_role';
SET request.jwt.claim.sub = '';
SELECT public.assert_true(public.has_role('00000000-0000-4000-8000-0000000000ad', 'admin'), 'service role still checks roles');
