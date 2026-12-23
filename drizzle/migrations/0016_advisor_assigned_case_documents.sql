-- Assigned case staff (mortgage_advisor and the other roles in is_active_case_staff) may READ the
-- documents of cases assigned to them, and nothing else. Access follows can_manage_case(), so it
-- ends the moment the role or the assignment is removed. No write access is added.
--
-- Customer file paths are <owner user_id>/<case_id>/...; bank files stay tender/<case_id>/...
-- Path segments are parsed without a bare ::uuid cast: Postgres does not promise to evaluate
-- policy conditions left to right, so a malformed name could otherwise raise an error.

CREATE OR REPLACE FUNCTION public.try_uuid(_value text)
RETURNS uuid
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE WHEN _value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN _value::uuid END;
$$;

-- The case a customer file belongs to: only when the first folder is that case's owner.
CREATE OR REPLACE FUNCTION public.customer_document_case_id(_name text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id
  FROM public.cases c
  WHERE c.id = public.try_uuid(split_part(_name, '/', 2))
    AND c.user_id = public.try_uuid(split_part(_name, '/', 1));
$$;

-- The case a bank (tender) file belongs to.
CREATE OR REPLACE FUNCTION public.tender_document_case_id(_name text)
RETURNS uuid
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE WHEN split_part(_name, '/', 1) = 'tender' THEN public.try_uuid(split_part(_name, '/', 2)) END;
$$;

REVOKE EXECUTE ON FUNCTION public.customer_document_case_id(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.customer_document_case_id(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.try_uuid(text), public.tender_document_case_id(text) TO authenticated, service_role;

-- Document rows of assigned cases.
DROP POLICY IF EXISTS "Assigned case staff can view case docs" ON public.case_documents;
CREATE POLICY "Assigned case staff can view case docs" ON public.case_documents
  FOR SELECT TO authenticated
  USING (public.can_manage_case(case_id));

-- Customer files of assigned cases.
DROP POLICY IF EXISTS "Assigned case staff can read case files" ON storage.objects;
CREATE POLICY "Assigned case staff can read case files" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'case-documents'
    AND public.customer_document_case_id(name) IS NOT NULL
    AND public.can_manage_case(public.customer_document_case_id(name)));

-- Bank files: same rule as before (tender/<case_id>/..., can_manage_case), with a safe cast.
-- The explicit tender/ and non-null checks matter: can_manage_case(NULL) is true for an admin,
-- and this policy also allows writes, so it must never match a customer path.
DROP POLICY IF EXISTS "tender files staff" ON storage.objects;
CREATE POLICY "tender files staff" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'case-documents' AND split_part(name, '/', 1) = 'tender'
    AND public.tender_document_case_id(name) IS NOT NULL
    AND public.can_manage_case(public.tender_document_case_id(name)))
  WITH CHECK (bucket_id = 'case-documents' AND split_part(name, '/', 1) = 'tender'
    AND public.tender_document_case_id(name) IS NOT NULL
    AND public.can_manage_case(public.tender_document_case_id(name)));
