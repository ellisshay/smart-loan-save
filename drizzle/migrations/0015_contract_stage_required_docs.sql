-- A buyer still looking for a home has no purchase contract and needs a pre-approval.
-- intake_data.contract_stage = 'pre_approval' removes purchase_contract from the documents
-- that must be in the file before the 72-hour window starts. Any other value, or no answer
-- (every existing case), keeps requiring it exactly as before.
-- Mirrors requiredDocsFor() in src/types/intake.ts.
--
-- Also fixes the trigger reading the case's previous answers: check_sla_start() is a BEFORE
-- UPDATE trigger, and required_mortgage_docs_ready(id) reads the stored row, so the answer saved
-- by the same update was not seen. The trigger now passes NEW.case_type and NEW.intake_data.

CREATE OR REPLACE FUNCTION public.required_mortgage_doc_types(_case_type public.case_type, _intake jsonb)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN _case_type = 'refi'::public.case_type
      THEN ARRAY['mortgage_report','id_card','payslips','bank_statements']::text[]
    WHEN COALESCE(_intake->>'contract_stage', '') = 'pre_approval'
      THEN ARRAY['id_card','payslips','bank_statements']::text[]
    ELSE ARRAY['id_card','payslips','bank_statements','purchase_contract']::text[]
  END;
$$;

REVOKE EXECUTE ON FUNCTION public.required_mortgage_doc_types(public.case_type, jsonb) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.required_mortgage_doc_types(public.case_type, jsonb) TO authenticated, service_role;

-- Same grants as the existing one-argument function: it answers only whether the given
-- case's stored documents cover a list, which required_mortgage_docs_ready(uuid) already does.
CREATE OR REPLACE FUNCTION public.required_mortgage_docs_ready(_case_id uuid, _case_type public.case_type, _intake jsonb)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _missing int;
BEGIN
  IF _case_type IS NULL THEN RETURN false; END IF;

  SELECT count(*) INTO _missing
  FROM unnest(public.required_mortgage_doc_types(_case_type, _intake)) AS r(doc_type)
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.case_documents d
    WHERE d.case_id = _case_id
      AND d.doc_type = r.doc_type
      AND COALESCE(d.ai_extracted_data->>'overall','') IN ('verified','review')
  );

  RETURN _missing = 0;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.required_mortgage_docs_ready(uuid, public.case_type, jsonb) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.required_mortgage_docs_ready(uuid, public.case_type, jsonb) TO authenticated, service_role;

-- Existing callers keep the same signature; it now honours contract_stage too.
CREATE OR REPLACE FUNCTION public.required_mortgage_docs_ready(_case_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _type public.case_type;
  _intake jsonb;
BEGIN
  SELECT case_type, intake_data INTO _type, _intake FROM public.cases WHERE id = _case_id;
  RETURN public.required_mortgage_docs_ready(_case_id, _type, _intake);
END;
$$;

CREATE OR REPLACE FUNCTION public.check_sla_start()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.payment_succeeded = true AND NEW.intake_complete = true THEN
    IF public.required_mortgage_docs_ready(NEW.id, NEW.case_type, NEW.intake_data) THEN
      IF NEW.sla_started_at IS NULL THEN
        NEW.sla_started_at = now();
        NEW.sla_due_at = now() + interval '72 hours';
      END IF;
      IF NEW.status IN ('WaitingForPayment','PaymentSucceeded','WaitingForDocs') THEN
        NEW.status = 'InAnalysis';
      END IF;
    ELSE
      -- Payment is kept, but operational work has not started because required
      -- documents are still missing or unusable.
      IF NEW.sla_started_at IS NULL AND NEW.status IN ('WaitingForPayment','PaymentSucceeded','Draft') THEN
        NEW.status = 'WaitingForDocs';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.required_mortgage_doc_types(public.case_type, jsonb)
IS 'Documents that must be usable before the 72-hour window starts. purchase_contract is skipped only when intake_data.contract_stage = pre_approval.';
