\set ON_ERROR_STOP 1
-- Assigned mortgage advisors read their cases' documents; nobody else gains access.
CREATE FUNCTION public.assert_true(ok boolean, label text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL: %', label; END IF; RAISE NOTICE 'PASS: %', label; END $$;
CREATE FUNCTION public.assert_denied(statement text, label text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN
 BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'PASS: %', label; RETURN; END;
 RAISE EXCEPTION 'FAIL: % was allowed', label;
END $$;
GRANT EXECUTE ON FUNCTION public.assert_true(boolean, text), public.assert_denied(text, text) TO authenticated, anon;

-- People: client 1, client 2, advisor A (assigned), advisor B (not assigned), admin, plain user.
INSERT INTO public.user_roles VALUES
  ('00000000-0000-4000-8000-00000000000a','mortgage_advisor'),
  ('00000000-0000-4000-8000-00000000000b','mortgage_advisor'),
  ('00000000-0000-4000-8000-0000000000ad','admin');
INSERT INTO public.cases VALUES
  ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-00000000000a'),
  ('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002', NULL),
  ('10000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-0000000000ff');
INSERT INTO public.case_documents(case_id, file_path) VALUES
  ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000001/payslips/a.pdf'),
  ('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002/10000000-0000-4000-8000-000000000002/id_card/b.pdf'),
  ('10000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000002/10000000-0000-4000-8000-000000000003/id_card/c.pdf');
INSERT INTO storage.objects(bucket_id, name) VALUES
  ('case-documents','00000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000001/payslips/a.pdf'),
  ('case-documents','00000000-0000-4000-8000-000000000002/10000000-0000-4000-8000-000000000002/id_card/b.pdf'),
  ('case-documents','00000000-0000-4000-8000-000000000002/10000000-0000-4000-8000-000000000003/id_card/c.pdf'),
  -- Case 1's id under client 2's folder: not a file of case 1.
  ('case-documents','00000000-0000-4000-8000-000000000002/10000000-0000-4000-8000-000000000001/planted.pdf'),
  ('case-documents','tender/10000000-0000-4000-8000-000000000001/bank-offer.pdf'),
  ('case-documents','tender/10000000-0000-4000-8000-000000000002/bank-offer.pdf'),
  -- Unusual names must not break queries for anyone.
  ('case-documents','tender/not-a-uuid/x.pdf'),
  ('case-documents','tender'),
  ('case-documents','00000000-0000-4000-8000-000000000001/not-a-uuid/x.pdf'),
  ('case-documents','loose-file.pdf'),
  ('other-bucket','00000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000001/x.pdf');

SET ROLE authenticated;
SET request.jwt.claim.role = 'authenticated';

-- Assigned advisor A.
SET request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000a';
SELECT public.assert_true((SELECT count(*) FROM public.case_documents) = 1, 'assigned advisor sees the assigned case document row');
SELECT public.assert_true((SELECT array_agg(name ORDER BY name) FROM storage.objects) = ARRAY[
  '00000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000001/payslips/a.pdf',
  'tender/10000000-0000-4000-8000-000000000001/bank-offer.pdf'], 'assigned advisor reads the case file and its bank file only (no planted path, no other bucket)');
SELECT public.log_audit('view_document', 'document', 'x', '10000000-0000-4000-8000-000000000001');
SELECT public.assert_denied($q$SELECT public.log_audit('view_document', 'document', 'x', '10000000-0000-4000-8000-000000000002')$q$, 'assigned advisor cannot log against another case');
DELETE FROM storage.objects WHERE name LIKE '00000000-0000-4000-8000-000000000001/%';
SELECT public.assert_true((SELECT count(*) FROM storage.objects WHERE name LIKE '00000000-0000-4000-8000-000000000001/1%') = 1, 'assigned advisor cannot delete customer files');
SELECT public.assert_denied($q$INSERT INTO storage.objects(bucket_id, name) VALUES ('case-documents','00000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000001/advisor.pdf')$q$, 'assigned advisor cannot write into the customer folder');

-- Unassigned advisor B.
SET request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000b';
SELECT public.assert_true((SELECT count(*) FROM public.case_documents) = 0, 'unassigned advisor sees no document rows');
SELECT public.assert_true((SELECT count(*) FROM storage.objects) = 0, 'unassigned advisor reads no files');
SELECT public.assert_denied($q$SELECT public.log_audit('view_document', 'document', 'x', '10000000-0000-4000-8000-000000000001')$q$, 'unassigned advisor cannot log against the case');

-- Assigned to a user who holds no staff role.
SET request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000ff';
SELECT public.assert_true((SELECT count(*) FROM public.case_documents) = 0 AND (SELECT count(*) FROM storage.objects) = 0, 'assignment without a staff role gives no access');

-- Clients keep their own access only.
SET request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
SELECT public.assert_true((SELECT count(*) FROM public.case_documents) = 1, 'client sees own document row');
SELECT public.assert_true((SELECT count(*) FROM storage.objects WHERE name NOT LIKE '00000000-0000-4000-8000-000000000001/%') = 0, 'client reads no other files');

-- Admin unchanged; the tender policy no longer matches customer paths for writes.
SET request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000ad';
SELECT public.assert_true((SELECT count(*) FROM public.case_documents) = 3, 'admin still sees every document row');
SELECT public.assert_denied($q$INSERT INTO storage.objects(bucket_id, name) VALUES ('case-documents','00000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000001/admin.pdf')$q$, 'admin gains no write into customer folders');
INSERT INTO storage.objects(bucket_id, name) VALUES ('case-documents','tender/10000000-0000-4000-8000-000000000001/admin-upload.pdf');
SELECT public.assert_true(true, 'admin still uploads bank files under tender/<case_id>/');

-- Anonymous visitors see nothing.
RESET ROLE;
SET ROLE anon;
SET request.jwt.claim.sub = '';
SELECT public.assert_denied($q$SELECT count(*) FROM storage.objects$q$, 'anonymous storage read blocked');

-- Removing the assignment ends access.
RESET ROLE;
UPDATE public.cases SET assigned_advisor_id = NULL WHERE id = '10000000-0000-4000-8000-000000000001';
SET ROLE authenticated;
SET request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000a';
SELECT public.assert_true((SELECT count(*) FROM public.case_documents) = 0 AND (SELECT count(*) FROM storage.objects) = 0, 'advisor loses access when unassigned');

-- Removing the role ends access, even while still assigned.
RESET ROLE;
UPDATE public.cases SET assigned_advisor_id = '00000000-0000-4000-8000-00000000000a' WHERE id = '10000000-0000-4000-8000-000000000001';
DELETE FROM public.user_roles WHERE user_id = '00000000-0000-4000-8000-00000000000a';
SET ROLE authenticated;
SET request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000a';
SELECT public.assert_true((SELECT count(*) FROM public.case_documents) = 0 AND (SELECT count(*) FROM storage.objects) = 0, 'advisor loses access when the role is removed');
SELECT public.assert_denied($q$SELECT public.log_audit('view_document', 'document', 'x', '10000000-0000-4000-8000-000000000001')$q$, 'former advisor cannot log against the case');
RESET ROLE;
