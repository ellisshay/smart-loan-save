-- TEST PROJECT ONLY. apply-migrations.ps1 runs this last. Everything here is rolled back.
-- Checks the schema that came out, not only that the files ran: the order of the migrations decides
-- which definition wins, and the launch migration's rule must win over drizzle 0015's:
-- a document in review is NOT approved; only a verified one counts, and only together with
-- payment and a complete questionnaire does the 72-hour window start.
-- Synthetic data only (@example.test), no mail, no payment provider.
\set ON_ERROR_STOP 1
BEGIN;

CREATE FUNCTION pg_temp.ok(passed boolean, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF passed IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL: %', label; END IF;
  RAISE NOTICE 'PASS: %', label;
END $$;

-- No scheduler and no network extension, and nothing able to run.
SELECT pg_temp.ok(NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname IN ('pg_cron', 'pg_net')), 'pg_cron and pg_net are not enabled');
SELECT pg_temp.ok(NOT EXISTS (SELECT 1 FROM cron.job), 'no job is scheduled');
SELECT pg_temp.ok(NOT EXISTS (SELECT 1 FROM net.recorded_requests), 'no HTTP call was made');

INSERT INTO auth.users(id, email) VALUES ('c0000000-0000-4000-8000-000000000001', 'check-setup@example.test');

-- 1 needs a contract, 2 pre-approval (no contract), 3 refinance, 4 pre-approval but not yet paid.
INSERT INTO public.cases(id, user_id, case_type, intake_data, status) VALUES
  ('c1000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'new',  '{"contract_stage":"signed"}',       'WaitingForPayment'),
  ('c1000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'new',  '{"contract_stage":"pre_approval"}', 'WaitingForPayment'),
  ('c1000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'refi', '{}',                                'WaitingForPayment'),
  ('c1000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001', 'new',  '{"contract_stage":"pre_approval"}', 'WaitingForPayment');

-- Every required document is there. One per case is only in review.
INSERT INTO public.case_documents(case_id, doc_type, file_name, file_path, ai_extracted_data)
SELECT c.id, t, t || '.pdf', c.id || '/' || t || '.pdf',
       jsonb_build_object('overall', CASE WHEN (c.id, t) IN (
         ('c1000000-0000-4000-8000-000000000001'::uuid, 'purchase_contract'),
         ('c1000000-0000-4000-8000-000000000002'::uuid, 'payslips'),
         ('c1000000-0000-4000-8000-000000000003'::uuid, 'mortgage_report')) THEN 'review' ELSE 'verified' END)
FROM public.cases c
CROSS JOIN LATERAL unnest(public.required_mortgage_doc_types(c.case_type, c.intake_data)) AS t
WHERE c.user_id = 'c0000000-0000-4000-8000-000000000001';

-- review => false, in both forms of the function.
SELECT pg_temp.ok(NOT public.required_mortgage_docs_ready('c1000000-0000-4000-8000-000000000001', 'new', '{"contract_stage":"signed"}'), 'contract required, contract in review: not ready (3 arguments)');
SELECT pg_temp.ok(NOT public.required_mortgage_docs_ready('c1000000-0000-4000-8000-000000000001'::uuid), 'contract required, contract in review: not ready (1 argument)');
SELECT pg_temp.ok(NOT public.required_mortgage_docs_ready('c1000000-0000-4000-8000-000000000002', 'new', '{"contract_stage":"pre_approval"}'), 'no contract required, payslips in review: not ready (3 arguments)');
SELECT pg_temp.ok(NOT public.required_mortgage_docs_ready('c1000000-0000-4000-8000-000000000002'::uuid), 'no contract required, payslips in review: not ready (1 argument)');
SELECT pg_temp.ok(NOT public.required_mortgage_docs_ready('c1000000-0000-4000-8000-000000000003'::uuid), 'refinance, mortgage report in review: not ready');

-- The trigger: paid and complete, but a document in review => the window does not start.
UPDATE public.cases SET payment_succeeded = true, intake_complete = true
WHERE id IN ('c1000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000002', 'c1000000-0000-4000-8000-000000000003');
SELECT pg_temp.ok((SELECT bool_and(sla_started_at IS NULL AND status = 'WaitingForDocs') FROM public.cases
                   WHERE id IN ('c1000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000002', 'c1000000-0000-4000-8000-000000000003')),
                  'paid and complete with a document in review: the 72 hours do not start');

-- verified => true, and the window starts when the document is approved (document trigger touches the case).
UPDATE public.case_documents SET ai_extracted_data = '{"overall":"verified"}'
WHERE case_id IN ('c1000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000002', 'c1000000-0000-4000-8000-000000000003');
SELECT pg_temp.ok(public.required_mortgage_docs_ready('c1000000-0000-4000-8000-000000000001', 'new', '{"contract_stage":"signed"}'), 'contract required, all verified: ready (3 arguments)');
SELECT pg_temp.ok(public.required_mortgage_docs_ready('c1000000-0000-4000-8000-000000000002'::uuid), 'no contract required, all verified: ready (1 argument)');
SELECT pg_temp.ok((SELECT bool_and(sla_started_at IS NOT NULL AND sla_due_at = sla_started_at + interval '72 hours' AND status = 'InAnalysis') FROM public.cases
                   WHERE id IN ('c1000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000002', 'c1000000-0000-4000-8000-000000000003')),
                  'all verified, paid and complete: the 72 hours start');

-- Contract required: without the contract at all, everything else verified, it is not ready.
DELETE FROM public.case_documents WHERE case_id = 'c1000000-0000-4000-8000-000000000001' AND doc_type = 'purchase_contract';
SELECT pg_temp.ok(NOT public.required_mortgage_docs_ready('c1000000-0000-4000-8000-000000000001'::uuid), 'contract required and missing: not ready');

-- verified alone is not enough: case 4 has every document verified but is not paid.
UPDATE public.case_documents SET ai_extracted_data = '{"overall":"verified"}' WHERE case_id = 'c1000000-0000-4000-8000-000000000004';
UPDATE public.cases SET intake_complete = true WHERE id = 'c1000000-0000-4000-8000-000000000004';
SELECT pg_temp.ok((SELECT sla_started_at IS NULL FROM public.cases WHERE id = 'c1000000-0000-4000-8000-000000000004'), 'all verified and complete but not paid: the 72 hours do not start');
UPDATE public.cases SET payment_succeeded = true WHERE id = 'c1000000-0000-4000-8000-000000000004';
SELECT pg_temp.ok((SELECT sla_started_at IS NOT NULL FROM public.cases WHERE id = 'c1000000-0000-4000-8000-000000000004'), 'then paid: the 72 hours start');

-- The checks made no call and scheduled nothing either.
SELECT pg_temp.ok(NOT EXISTS (SELECT 1 FROM net.recorded_requests) AND NOT EXISTS (SELECT 1 FROM cron.job), 'the checks themselves called nothing');

ROLLBACK;
