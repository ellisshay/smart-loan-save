-- TEST PROJECT ONLY. apply-migrations.ps1 runs this before the first migration.
--
-- The migrations schedule jobs (drizzle 0006) and HTTP calls (drizzle 0008) that address the LIVE
-- project. A test project must not be able to run them at any point, including when the setup
-- stops halfway. Removing them at the end is not enough, so here:
--   1. pg_cron and pg_net must not be installed: without them nothing in the database can run on a
--      timer or open a network connection.
--   2. Inert stand-ins for the cron and net schemas let the migrations that mention them run.
--      A "scheduled" job is only a row, always inactive; an "HTTP call" is only a row. Nothing runs.
-- apply-migrations.ps1 also removes the two CREATE EXTENSION lines from its copies of the
-- migrations and replaces the live project's address in them with one that does not exist.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname IN ('pg_cron', 'pg_net')) THEN
    RAISE EXCEPTION 'Refusing: pg_cron or pg_net is enabled in this project. Disable both (Database > Extensions) and run again.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname IN ('cron', 'net')
             AND COALESCE(obj_description(oid, 'pg_namespace'), '') <> 'test-env stand-in: nothing here runs') THEN
    RAISE EXCEPTION 'Refusing: a cron or net schema exists that this script did not create.';
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS cron;
COMMENT ON SCHEMA cron IS 'test-env stand-in: nothing here runs';
CREATE TABLE IF NOT EXISTS cron.job (
  jobid bigserial PRIMARY KEY,
  jobname text UNIQUE,
  schedule text,
  command text,
  active boolean NOT NULL DEFAULT false CHECK (active = false)
);
CREATE OR REPLACE FUNCTION cron.schedule(job_name text, schedule text, command text) RETURNS bigint LANGUAGE sql AS
$$ INSERT INTO cron.job(jobname, schedule, command) VALUES (job_name, schedule, command)
   ON CONFLICT (jobname) DO UPDATE SET schedule = excluded.schedule, command = excluded.command RETURNING jobid $$;
CREATE OR REPLACE FUNCTION cron.schedule(schedule text, command text) RETURNS bigint LANGUAGE sql AS
$$ INSERT INTO cron.job(schedule, command) VALUES (schedule, command) RETURNING jobid $$;
CREATE OR REPLACE FUNCTION cron.unschedule(job_name text) RETURNS boolean LANGUAGE sql AS
$$ WITH d AS (DELETE FROM cron.job WHERE jobname = job_name RETURNING 1) SELECT EXISTS (SELECT 1 FROM d) $$;
CREATE OR REPLACE FUNCTION cron.unschedule(job_id bigint) RETURNS boolean LANGUAGE sql AS
$$ WITH d AS (DELETE FROM cron.job WHERE jobid = job_id RETURNING 1) SELECT EXISTS (SELECT 1 FROM d) $$;
CREATE OR REPLACE FUNCTION cron.alter_job(job_id bigint, schedule text DEFAULT NULL, command text DEFAULT NULL,
  database text DEFAULT NULL, username text DEFAULT NULL, active boolean DEFAULT NULL) RETURNS void LANGUAGE sql AS
$$ UPDATE cron.job SET schedule = COALESCE(alter_job.schedule, job.schedule), command = COALESCE(alter_job.command, job.command)
   WHERE jobid = job_id $$;

CREATE SCHEMA IF NOT EXISTS net;
COMMENT ON SCHEMA net IS 'test-env stand-in: nothing here runs';
CREATE TABLE IF NOT EXISTS net.recorded_requests (id bigserial PRIMARY KEY, method text, url text, at timestamptz DEFAULT now());
CREATE OR REPLACE FUNCTION net.http_post(url text, body jsonb DEFAULT '{}'::jsonb, params jsonb DEFAULT '{}'::jsonb,
  headers jsonb DEFAULT '{}'::jsonb, timeout_milliseconds int DEFAULT 5000) RETURNS bigint LANGUAGE sql AS
$$ INSERT INTO net.recorded_requests(method, url) VALUES ('POST', url) RETURNING id $$;
CREATE OR REPLACE FUNCTION net.http_get(url text, params jsonb DEFAULT '{}'::jsonb, headers jsonb DEFAULT '{}'::jsonb,
  timeout_milliseconds int DEFAULT 5000) RETURNS bigint LANGUAGE sql AS
$$ INSERT INTO net.recorded_requests(method, url) VALUES ('GET', url) RETURNING id $$;

REVOKE ALL ON SCHEMA cron, net FROM PUBLIC;
DO $$ BEGIN RAISE NOTICE 'OK: no scheduler and no network extension; inert stand-ins in place'; END $$;
