-- ROLLBACK. Restores the state before 0016, as built from this repository's migration history.
-- Before running 0016 on the live database, save the live definitions too (docs/TEST_ENVIRONMENT.md, 'snapshot'),
-- and prefer that snapshot if it differs from this file.
BEGIN;
DROP POLICY IF EXISTS "Assigned case staff can view case docs" ON public.case_documents;
DROP POLICY IF EXISTS "Assigned case staff can read case files" ON storage.objects;
DROP POLICY IF EXISTS "tender files staff" ON storage.objects;
-- The previous bank-files policy, as it was (note: its bare ::uuid cast errors on a malformed path).
CREATE POLICY "tender files staff" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'case-documents' AND (storage.foldername(name))[1] = 'tender' AND public.can_manage_case(((storage.foldername(name))[2])::uuid))
  WITH CHECK (bucket_id = 'case-documents' AND (storage.foldername(name))[1] = 'tender' AND public.can_manage_case(((storage.foldername(name))[2])::uuid));
DROP FUNCTION IF EXISTS public.customer_document_case_id(text);
DROP FUNCTION IF EXISTS public.tender_document_case_id(text);
DROP FUNCTION IF EXISTS public.try_uuid(text);
COMMIT;