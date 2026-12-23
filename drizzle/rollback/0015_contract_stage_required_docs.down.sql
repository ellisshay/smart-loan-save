-- ROLLBACK. Restores the state before 0015, as built from this repository's migration history.
-- Before running 0015 on the live database, save the live definitions too (docs/TEST_ENVIRONMENT.md, 'snapshot'),
-- and prefer that snapshot if it differs from this file.
BEGIN;
CREATE OR REPLACE FUNCTION public.check_sla_start()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.payment_succeeded = true AND NEW.intake_complete = true THEN
    IF public.required_mortgage_docs_ready(NEW.id) THEN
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
$function$
;

CREATE OR REPLACE FUNCTION public.required_mortgage_docs_ready(_case_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _type public.case_type;
  _required text[];
  _missing int;
BEGIN
  SELECT case_type INTO _type FROM public.cases WHERE id = _case_id;
  IF _type IS NULL THEN RETURN false; END IF;

  _required := CASE
    WHEN _type = 'refi'::public.case_type
      THEN ARRAY['mortgage_report','id_card','payslips','bank_statements']::text[]
    ELSE ARRAY['id_card','payslips','bank_statements','purchase_contract']::text[]
  END;

  SELECT count(*) INTO _missing
  FROM unnest(_required) AS r(doc_type)
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.case_documents d
    WHERE d.case_id = _case_id
      AND d.doc_type = r.doc_type
      AND COALESCE(d.ai_extracted_data->>'overall','') IN ('verified','review')
  );

  RETURN _missing = 0;
END;
$function$
;

DROP FUNCTION IF EXISTS public.required_mortgage_docs_ready(uuid, public.case_type, jsonb);
DROP FUNCTION IF EXISTS public.required_mortgage_doc_types(public.case_type, jsonb);
COMMIT;
