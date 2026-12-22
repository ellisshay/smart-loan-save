\set ON_ERROR_STOP 1
-- The 72-hour window (sla_started_at) starts only when the file is complete. A pre-approval
-- case (no purchase contract yet) is complete without the contract; an unanswered case is not.
CREATE FUNCTION public.assert_true(ok boolean, label text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL: %', label; END IF; RAISE NOTICE 'PASS: %', label; END $$;

-- The production trigger, created by the original migration on public.cases.
CREATE TRIGGER check_case_sla BEFORE UPDATE ON public.cases FOR EACH ROW EXECUTE FUNCTION public.check_sla_start();

-- Submitted cases waiting for payment, as they are just before Cardcom confirms.
INSERT INTO public.cases(id, case_type, intake_data, status) VALUES
  ('30000000-0000-4000-8000-000000000001', 'new', '{}', 'WaitingForPayment'),                                   -- existing case, never answered
  ('30000000-0000-4000-8000-000000000002', 'new', '{"contract_stage":"pre_approval"}', 'WaitingForPayment'),
  ('30000000-0000-4000-8000-000000000003', 'new', '{"contract_stage":"signed"}', 'WaitingForPayment'),
  ('30000000-0000-4000-8000-000000000004', 'new', '{}', 'WaitingForPayment'),                                   -- answers in the same update that pays
  ('30000000-0000-4000-8000-000000000005', 'refi', '{"contract_stage":"pre_approval"}', 'WaitingForPayment');

-- Core documents for every case, usable (verified). No purchase contract anywhere yet.
INSERT INTO public.case_documents(case_id, doc_type, ai_extracted_data)
SELECT c.id, t, '{"overall":"verified"}'::jsonb
FROM public.cases c, unnest(ARRAY['id_card','payslips','bank_statements']) t;
INSERT INTO public.case_documents(case_id, doc_type, ai_extracted_data)
VALUES ('30000000-0000-4000-8000-000000000005', 'mortgage_report', '{"overall":"verified"}');

UPDATE public.cases SET payment_succeeded = true, intake_complete = true
WHERE id IN ('30000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000005');

SELECT public.assert_true((SELECT sla_started_at IS NULL AND status = 'WaitingForDocs' FROM public.cases WHERE id = '30000000-0000-4000-8000-000000000001'), 'unanswered case still waits for the contract (behaviour unchanged)');
SELECT public.assert_true((SELECT sla_started_at IS NOT NULL AND sla_due_at = sla_started_at + interval '72 hours' AND status = 'InAnalysis' FROM public.cases WHERE id = '30000000-0000-4000-8000-000000000002'), 'pre-approval case starts the 72 hours without a contract');
SELECT public.assert_true((SELECT sla_started_at IS NULL FROM public.cases WHERE id = '30000000-0000-4000-8000-000000000003'), 'signed-contract case waits for the contract');
SELECT public.assert_true((SELECT sla_started_at IS NOT NULL FROM public.cases WHERE id = '30000000-0000-4000-8000-000000000005'), 'refinance unaffected by contract_stage');

-- The answer saved in the same update is seen by the trigger (it used to read the old row).
UPDATE public.cases SET payment_succeeded = true, intake_complete = true, intake_data = '{"contract_stage":"pre_approval"}'
WHERE id = '30000000-0000-4000-8000-000000000004';
SELECT public.assert_true((SELECT sla_started_at IS NOT NULL FROM public.cases WHERE id = '30000000-0000-4000-8000-000000000004'), 'answer saved in the same update starts the window');

-- The unanswered case starts once the contract is uploaded and verified (document trigger touches the case).
INSERT INTO public.case_documents(case_id, doc_type, ai_extracted_data) VALUES ('30000000-0000-4000-8000-000000000001', 'purchase_contract', '{"overall":"verified"}');
SELECT public.assert_true((SELECT sla_started_at IS NOT NULL FROM public.cases WHERE id = '30000000-0000-4000-8000-000000000001'), 'unanswered case starts after the contract arrives');

-- The signed case answers "no contract yet": it starts on that save.
UPDATE public.cases SET intake_data = '{"contract_stage":"pre_approval"}' WHERE id = '30000000-0000-4000-8000-000000000003';
SELECT public.assert_true((SELECT sla_started_at IS NOT NULL FROM public.cases WHERE id = '30000000-0000-4000-8000-000000000003'), 'switching to pre-approval starts the window');

-- Existing one-argument function keeps its signature and honours the answer.
SELECT public.assert_true(public.required_mortgage_docs_ready('30000000-0000-4000-8000-000000000002'::uuid), 'one-argument readiness honours pre_approval');

-- Grants unchanged in spirit: anonymous callers cannot run the readiness functions.
SET ROLE anon;
DO $$ BEGIN
  PERFORM public.required_mortgage_docs_ready('30000000-0000-4000-8000-000000000002'::uuid, 'new', '{}'::jsonb);
  RAISE EXCEPTION 'FAIL: anonymous readiness probe was allowed';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS: anonymous readiness probe blocked';
END $$;
RESET ROLE;
