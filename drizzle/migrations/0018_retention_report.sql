-- Retention REPORT ONLY (src/lib/privacy.ts DATA_MAP). Lists what the retention rules would delete.
-- It deletes nothing and is not scheduled. Deletion needs a separate, owner-approved change.
--
-- Rules:
--   closed_case        closed case (ClosedWon / ClosedLost) with no change for 7 years, and its documents
--   stale_draft        unpaid, unsubmitted case (Draft / WaitingForPayment) with no change for 12 months
--   audit_log          audit entries older than 7 years
-- Cases has no closed_at column, so the last update of a closed case stands in for its closing date.
-- Anything belonging to a customer with a privacy request under legal hold is reported as held.

CREATE OR REPLACE FUNCTION public.retention_report(_as_of timestamptz DEFAULT now())
RETURNS TABLE(rule text, object_type text, object_id text, case_id uuid, file_path text, due_since timestamptz, held boolean)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH held_users AS (
    SELECT DISTINCT pr.user_id FROM public.privacy_requests pr WHERE pr.legal_hold
  ),
  closed AS (
    SELECT c.id, c.user_id, c.updated_at + interval '7 years' AS due
    FROM public.cases c
    WHERE c.status::text IN ('ClosedWon', 'ClosedLost') AND c.updated_at + interval '7 years' <= _as_of
  ),
  drafts AS (
    SELECT c.id, c.user_id, c.updated_at + interval '12 months' AS due
    FROM public.cases c
    WHERE c.status::text IN ('Draft', 'WaitingForPayment')
      AND NOT c.payment_succeeded AND NOT c.intake_complete
      AND c.updated_at + interval '12 months' <= _as_of
  )
  SELECT 'closed_case', 'case', x.id::text, x.id, NULL::text, x.due, x.user_id IN (SELECT user_id FROM held_users) FROM closed x
  UNION ALL
  SELECT 'closed_case', 'document', d.id::text, x.id, d.file_path, x.due, x.user_id IN (SELECT user_id FROM held_users)
    FROM closed x JOIN public.case_documents d ON d.case_id = x.id
  UNION ALL
  SELECT 'stale_draft', 'case', x.id::text, x.id, NULL::text, x.due, x.user_id IN (SELECT user_id FROM held_users) FROM drafts x
  UNION ALL
  SELECT 'stale_draft', 'document', d.id::text, x.id, d.file_path, x.due, x.user_id IN (SELECT user_id FROM held_users)
    FROM drafts x JOIN public.case_documents d ON d.case_id = x.id
  UNION ALL
  SELECT 'audit_log', 'audit_entry', a.id::text, a.case_id, NULL::text, a.created_at + interval '7 years', false
    FROM public.audit_log a WHERE a.created_at + interval '7 years' <= _as_of;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.retention_report(timestamptz) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.retention_report(timestamptz) TO authenticated, service_role;
