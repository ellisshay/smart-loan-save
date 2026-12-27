-- ROLLBACK. Restores the state before 0017, as built from this repository's migration history.
-- Before running 0017 on the live database, save the live definitions too (docs/TEST_ENVIRONMENT.md, 'snapshot'),
-- and prefer that snapshot if it differs from this file.
BEGIN;
-- Repository history had no limits on the bucket. If the live snapshot shows other values, use those.
UPDATE storage.buckets SET file_size_limit = NULL, allowed_mime_types = NULL WHERE id = 'case-documents';
COMMIT;
