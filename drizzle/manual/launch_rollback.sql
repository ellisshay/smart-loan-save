-- ROLLBACK for the launch database change (drizzle 0015-0018 and 20261224120000_launch_payments_reminders_sla).
-- Manual file, outside the migrations journal. Run only if the launch change has to be undone.
-- It restores the database BEHAVIOUR that was live before the change. It deletes no data:
-- the new tables (payment_attempts, case_reminders, reminder_optouts, quick_result_requests,
-- balance_report_analyses) and the column cases.intake_completed_at stay in place, unused by the old rules.
-- The server functions keep working with or without these tables.
-- Safe to run more than once. After it, the launch change can be applied again as is.

-- 1. The 72-hour window: back to the earlier rule (starts on payment and a completed questionnaire).
CREATE OR REPLACE FUNCTION public.check_sla_start()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.payment_succeeded = true AND NEW.intake_complete = true AND NEW.sla_started_at IS NULL THEN
    NEW.sla_started_at = now();
    NEW.sla_due_at = now() + interval '72 hours';
    NEW.status = 'WaitingForDocs';
  END IF;
  RETURN NEW;
END;
$$;

-- 2. Triggers added by the change.
DROP TRIGGER IF EXISTS trg_recheck_case_after_document_change ON public.case_documents;
DROP TRIGGER IF EXISTS trg_stamp_intake_completed ON public.cases;

-- 3. Recording a payment by an administrator: back to the earlier form.
DROP FUNCTION IF EXISTS public.admin_mark_payment(uuid, text, text, numeric);
DROP FUNCTION IF EXISTS public.admin_release_payment_page(uuid, text);
CREATE OR REPLACE FUNCTION public.admin_mark_payment(_case_id uuid, _method text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  IF _method NOT IN ('cash', 'bank_transfer', 'test') THEN
    RAISE EXCEPTION 'invalid method';
  END IF;
  UPDATE public.cases
  SET payment_succeeded = true,
      status = 'PaymentSucceeded',
      updated_at = now()
  WHERE id = _case_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'case not found';
  END IF;
  PERFORM public.log_audit('admin_payment_marked', 'case', _case_id::text, _case_id,
    jsonb_build_object('method', _method), true);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_mark_payment(uuid, text) TO authenticated, service_role;

-- 4. Document access for assigned staff (0016): back to the earlier policies.
DROP POLICY IF EXISTS "Assigned case staff can view case docs" ON public.case_documents;
DROP POLICY IF EXISTS "Assigned case staff can read case files" ON storage.objects;
DROP POLICY IF EXISTS "tender files staff" ON storage.objects;
CREATE POLICY "tender files staff" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'case-documents' AND (storage.foldername(name))[1] = 'tender'
    AND public.can_manage_case(((storage.foldername(name))[2])::uuid))
  WITH CHECK (bucket_id = 'case-documents' AND (storage.foldername(name))[1] = 'tender'
    AND public.can_manage_case(((storage.foldername(name))[2])::uuid));

-- 5. Upload limits (0017): back to no limit in storage.
UPDATE storage.buckets SET file_size_limit = NULL, allowed_mime_types = NULL WHERE id = 'case-documents';

-- Not restored on purpose: the schedule of the simulated WhatsApp job (it sent nothing), and the
-- helper functions (required_mortgage_doc_types, required_mortgage_docs_ready, retention_report,
-- try_uuid, customer_document_case_id, tender_document_case_id), which nothing calls after this file.
