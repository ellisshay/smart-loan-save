-- ROLLBACK. Restores the state before 0018, as built from this repository's migration history.
-- Before running 0018 on the live database, save the live definitions too (docs/TEST_ENVIRONMENT.md, 'snapshot'),
-- and prefer that snapshot if it differs from this file.
BEGIN;
DROP FUNCTION IF EXISTS public.retention_report(timestamptz);
COMMIT;
