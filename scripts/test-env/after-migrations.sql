-- TEST PROJECT ONLY. Run once in the test project's SQL editor, right after the migrations.
-- drizzle 0006 schedules two jobs that call the LIVE project's functions by a fixed address.
-- In the test project they must not exist: they would call the live system on a timer.
DO $$
DECLARE j record;
BEGIN
  IF to_regclass('cron.job') IS NULL THEN
    RAISE NOTICE 'pg_cron is not enabled here: no scheduled jobs to remove';
    RETURN;
  END IF;
  FOR j IN SELECT jobid, jobname FROM cron.job
           WHERE command ILIKE '%galdnzngimxthzzjqkjc%' OR command ILIKE '%4b849b81-37df-4d9a-a81a-3227ac0be891%'
  LOOP
    PERFORM cron.unschedule(j.jobid);
    RAISE NOTICE 'removed scheduled job % (%), it pointed at the live project', j.jobid, j.jobname;
  END LOOP;
  IF EXISTS (SELECT 1 FROM cron.job WHERE command ILIKE '%galdnzngimxthzzjqkjc%' OR command ILIKE '%4b849b81-37df-4d9a-a81a-3227ac0be891%') THEN
    RAISE EXCEPTION 'a scheduled job still points at the live project';
  END IF;
END $$;

-- Nothing in the database may mention the live project. Fails loudly if something does.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND (p.prosrc ILIKE '%galdnzngimxthzzjqkjc%' OR p.prosrc ILIKE '%4b849b81-37df-4d9a-a81a-3227ac0be891%')
  ) THEN
    RAISE EXCEPTION 'a function in public still mentions the live project';
  END IF;
  RAISE NOTICE 'OK: no scheduled job or public function points at the live project';
END $$;
