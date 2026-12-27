-- TEST PROJECT ONLY. apply-migrations.ps1 runs this after the last migration.
-- Nothing could run before it (before-migrations.sql: no pg_cron, no pg_net, inert stand-ins), so this
-- is a check, not the protection: it removes the inert job rows drizzle 0006 recorded and fails loudly
-- if anything still points at the live project or could run.

-- The rows 0006 recorded in the stand-in. They never ran; they would call the live project if they could.
DELETE FROM cron.job
WHERE command ILIKE '%blocked-live-project.invalid%'
   OR command ILIKE '%galdnzngimxthzzjqkjc%' OR command ILIKE '%4b849b81-37df-4d9a-a81a-3227ac0be891%';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname IN ('pg_cron', 'pg_net')) THEN
    RAISE EXCEPTION 'pg_cron or pg_net was enabled during the setup';
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE active) THEN
    RAISE EXCEPTION 'a job is marked active';
  END IF;
  IF EXISTS (SELECT 1 FROM net.recorded_requests) THEN
    RAISE EXCEPTION 'a migration made an HTTP call during the setup (recorded, not sent)';
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job
             WHERE command ILIKE '%galdnzngimxthzzjqkjc%' OR command ILIKE '%4b849b81-37df-4d9a-a81a-3227ac0be891%') THEN
    RAISE EXCEPTION 'a job still points at the live project';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND (p.prosrc ILIKE '%galdnzngimxthzzjqkjc%' OR p.prosrc ILIKE '%4b849b81-37df-4d9a-a81a-3227ac0be891%')
  ) THEN
    RAISE EXCEPTION 'a function in public still mentions the live project';
  END IF;
  RAISE NOTICE 'OK: no scheduler, no network extension, no job or function pointing at the live project';
END $$;
