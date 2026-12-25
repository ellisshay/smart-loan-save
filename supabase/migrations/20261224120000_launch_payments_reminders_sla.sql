-- Launch readiness, stages A-C. NOT APPLIED: waits for the owner's explicit approval.
-- No existing row is changed or deleted. Safe to run more than once.
-- Rollback: drizzle/manual/launch_rollback.sql. Deployment order and checks: docs/LAUNCH_DEPLOY.md.
-- It includes the three earlier, never-applied files (20261118120000, 20261118123000, 20261118150000),
-- so those do not need to be applied separately.
-- Depends on drizzle 0015 (required_mortgage_docs_ready with three arguments, check_sla_start).

-- ---------------------------------------------------------------------------------------------
-- 1. Payment attempts: one row per payment page, so a second page is never opened beside a live one.
-- ---------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES public.cases(id) ON DELETE CASCADE,
  low_profile_id text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.payment_attempts ADD COLUMN IF NOT EXISTS amount numeric;
-- a short code only (declined, create_failed, abandoned), never provider responses or card data
ALTER TABLE public.payment_attempts ADD COLUMN IF NOT EXISTS failure_code text;
-- the address of the Cardcom page, so the same page is handed out again instead of opening a second one
ALTER TABLE public.payment_attempts ADD COLUMN IF NOT EXISTS page_url text;
ALTER TABLE public.payment_attempts DROP CONSTRAINT IF EXISTS payment_attempts_status_check;
ALTER TABLE public.payment_attempts ADD CONSTRAINT payment_attempts_status_check
  CHECK (status IN ('open', 'paid', 'failed', 'closed', 'duplicate'));
ALTER TABLE public.payment_attempts DROP CONSTRAINT IF EXISTS payment_attempts_failure_code_check;
ALTER TABLE public.payment_attempts ADD CONSTRAINT payment_attempts_failure_code_check
  CHECK (failure_code IS NULL OR char_length(failure_code) <= 40);
DROP INDEX IF EXISTS public.payment_attempts_case_open_idx;
-- The guard against parallel requests: a case can hold only one open payment page at a time.
CREATE UNIQUE INDEX IF NOT EXISTS payment_attempts_one_open_uidx ON public.payment_attempts (case_id) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS payment_attempts_case_created_idx ON public.payment_attempts (case_id, created_at DESC);
CREATE INDEX IF NOT EXISTS payment_attempts_status_idx ON public.payment_attempts (status, created_at DESC);

REVOKE ALL ON public.payment_attempts FROM anon, authenticated;
GRANT SELECT ON public.payment_attempts TO authenticated;
GRANT ALL ON public.payment_attempts TO service_role;
ALTER TABLE public.payment_attempts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read payment attempts" ON public.payment_attempts;
CREATE POLICY "Admins read payment attempts" ON public.payment_attempts
  FOR SELECT TO authenticated USING ((select public.is_admin()));

-- ---------------------------------------------------------------------------------------------
-- 2. "Send me the result" requests: kept also when the email fails; limits repeated attempts.
-- ---------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.quick_result_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_token uuid NOT NULL,
  email text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error text CHECK (last_error IS NULL OR char_length(last_error) <= 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS quick_result_requests_session_email_uidx
  ON public.quick_result_requests (session_token, lower(email));
CREATE INDEX IF NOT EXISTS quick_result_requests_unsent_idx
  ON public.quick_result_requests (status, created_at) WHERE status <> 'sent';

REVOKE ALL ON public.quick_result_requests FROM anon, authenticated;
GRANT SELECT ON public.quick_result_requests TO authenticated;
GRANT ALL ON public.quick_result_requests TO service_role;
ALTER TABLE public.quick_result_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read quick result requests" ON public.quick_result_requests;
CREATE POLICY "Admins read quick result requests" ON public.quick_result_requests
  FOR SELECT TO authenticated USING ((select public.is_admin()));

-- ---------------------------------------------------------------------------------------------
-- 3. Balance report analyses: enforces the daily limit on analyses per account.
-- ---------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.balance_report_analyses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL CHECK (status IN ('complete', 'needs_completion', 'conflict')),
  mode text NOT NULL CHECK (mode IN ('text', 'file')),
  model text NOT NULL,
  rechecked boolean NOT NULL DEFAULT false,
  track_count integer NOT NULL DEFAULT 0 CHECK (track_count BETWEEN 0 AND 12),
  report jsonb NOT NULL,
  issues jsonb NOT NULL DEFAULT '[]'::jsonb
);
CREATE INDEX IF NOT EXISTS balance_report_analyses_user_created_idx
  ON public.balance_report_analyses (user_id, created_at DESC);

REVOKE ALL ON public.balance_report_analyses FROM anon, authenticated;
GRANT SELECT ON public.balance_report_analyses TO authenticated;
GRANT ALL ON public.balance_report_analyses TO service_role;
ALTER TABLE public.balance_report_analyses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "owner reads own balance analyses" ON public.balance_report_analyses;
DROP POLICY IF EXISTS "admin reads balance analyses" ON public.balance_report_analyses;
DROP POLICY IF EXISTS "Owner or admin reads balance analyses" ON public.balance_report_analyses;
CREATE POLICY "Owner or admin reads balance analyses" ON public.balance_report_analyses
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()) OR (select public.is_admin()));

-- ---------------------------------------------------------------------------------------------
-- 4. Payment reminders. They are counted from the moment the questionnaire was submitted.
--    Cases submitted before this migration keep intake_completed_at NULL and are never reminded.
-- ---------------------------------------------------------------------------------------------
ALTER TABLE public.cases ADD COLUMN IF NOT EXISTS intake_completed_at timestamptz;

CREATE OR REPLACE FUNCTION public.stamp_intake_completed()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.intake_completed_at := CASE WHEN NEW.intake_complete THEN now() ELSE NULL END;
  ELSIF NEW.intake_complete AND NOT COALESCE(OLD.intake_complete, false) THEN
    NEW.intake_completed_at := now();
  ELSE
    -- the timestamp is set only here, never by a caller
    NEW.intake_completed_at := OLD.intake_completed_at;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_stamp_intake_completed ON public.cases;
CREATE TRIGGER trg_stamp_intake_completed
BEFORE INSERT OR UPDATE ON public.cases
FOR EACH ROW EXECUTE FUNCTION public.stamp_intake_completed();

CREATE INDEX IF NOT EXISTS cases_unpaid_completed_idx
  ON public.cases (intake_completed_at) WHERE intake_complete AND NOT payment_succeeded;

-- One row per case and reminder kind: the unique key is what prevents a second send.
CREATE TABLE IF NOT EXISTS public.case_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES public.cases(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('payment_24h', 'payment_72h', 'payment_7d', 'admin_ready')),
  status text NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'sent', 'failed', 'skipped')),
  attempts integer NOT NULL DEFAULT 1 CHECK (attempts >= 0),
  last_error text CHECK (last_error IS NULL OR char_length(last_error) <= 80),
  stop_token uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  UNIQUE (case_id, kind)
);
CREATE UNIQUE INDEX IF NOT EXISTS case_reminders_stop_token_uidx ON public.case_reminders (stop_token);
CREATE INDEX IF NOT EXISTS case_reminders_created_idx ON public.case_reminders (created_at DESC, id DESC);

REVOKE ALL ON public.case_reminders FROM anon, authenticated;
GRANT SELECT ON public.case_reminders TO authenticated;
GRANT ALL ON public.case_reminders TO service_role;
ALTER TABLE public.case_reminders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read case reminders" ON public.case_reminders;
CREATE POLICY "Admins read case reminders" ON public.case_reminders
  FOR SELECT TO authenticated USING ((select public.is_admin()));

-- Customers who asked to stop receiving reminders.
CREATE TABLE IF NOT EXISTS public.reminder_optouts (
  user_id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.reminder_optouts FROM anon, authenticated;
GRANT SELECT ON public.reminder_optouts TO authenticated;
GRANT ALL ON public.reminder_optouts TO service_role;
ALTER TABLE public.reminder_optouts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read reminder optouts" ON public.reminder_optouts;
CREATE POLICY "Admins read reminder optouts" ON public.reminder_optouts
  FOR SELECT TO authenticated USING ((select public.is_admin()));

-- ---------------------------------------------------------------------------------------------
-- 5. The 72-hour window: re-check the case whenever one of its documents is added, checked or removed,
--    so the window starts at the moment the last required document becomes usable (check_sla_start, 0015).
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.recheck_case_after_document_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _case_id uuid := COALESCE(NEW.case_id, OLD.case_id);
BEGIN
  UPDATE public.cases SET updated_at = now() WHERE id = _case_id;
  RETURN COALESCE(NEW, OLD);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.recheck_case_after_document_change() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS trg_recheck_case_after_document_change ON public.case_documents;
CREATE TRIGGER trg_recheck_case_after_document_change
AFTER INSERT OR UPDATE OR DELETE ON public.case_documents
FOR EACH ROW EXECUTE FUNCTION public.recheck_case_after_document_change();

-- ---------------------------------------------------------------------------------------------
-- 6. The simulated WhatsApp reminders are switched off: remove their schedule.
-- ---------------------------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'send-nudges-every-30min') THEN
    PERFORM cron.unschedule('send-nudges-every-30min');
  END IF;
END $$;

-- ---------------------------------------------------------------------------------------------
-- 7. A document passed to expert review is NOT an approved document: only a verified document
--    (automatic check passed, or approved by the operator) lets the 72-hour window start.
--    Replaces the function from drizzle 0015, which also accepted 'review'.
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.required_mortgage_docs_ready(_case_id uuid, _case_type public.case_type, _intake jsonb)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _missing int;
BEGIN
  IF _case_type IS NULL THEN RETURN false; END IF;

  SELECT count(*) INTO _missing
  FROM unnest(public.required_mortgage_doc_types(_case_type, _intake)) AS r(doc_type)
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.case_documents d
    WHERE d.case_id = _case_id
      AND d.doc_type = r.doc_type
      AND COALESCE(d.ai_extracted_data->>'overall', '') = 'verified'
  );

  RETURN _missing = 0;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.required_mortgage_docs_ready(uuid, public.case_type, jsonb) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.required_mortgage_docs_ready(uuid, public.case_type, jsonb) TO authenticated, service_role;
-- drizzle 0015 left the one-argument form callable without signing in.
REVOKE EXECUTE ON FUNCTION public.required_mortgage_docs_ready(uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.required_mortgage_docs_ready(uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- 8. A payment received outside the site (bank transfer, cash) is recorded by an administrator only
--    with a reference and the amount received, both kept in the audit log. A paid case is never marked again.
--    The earlier form, without a reference and with a "test" method, is closed.
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_mark_payment(_case_id uuid, _method text, _reference text, _amount numeric)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _ref text := btrim(COALESCE(_reference, ''));
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  IF _method IS NULL OR _method NOT IN ('cash', 'bank_transfer') THEN
    RAISE EXCEPTION 'invalid method';
  END IF;
  IF char_length(_ref) < 3 OR char_length(_ref) > 80 OR _ref ~ '[[:cntrl:]<>]' THEN
    RAISE EXCEPTION 'reference required';
  END IF;
  IF _amount IS NULL OR _amount <= 0 OR _amount > 100000 THEN
    RAISE EXCEPTION 'invalid amount';
  END IF;
  UPDATE public.cases
  SET payment_succeeded = true,
      status = 'PaymentSucceeded',
      updated_at = now()
  WHERE id = _case_id AND payment_succeeded = false;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'case not found or already paid';
  END IF;
  PERFORM public.log_audit('admin_payment_marked', 'case', _case_id::text, _case_id,
    jsonb_build_object('method', _method, 'reference', _ref, 'amount', _amount), true);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_mark_payment(uuid, text, text, numeric) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.admin_mark_payment(uuid, text, text, numeric) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_mark_payment(_case_id uuid, _method text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'reference required';
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_mark_payment(uuid, text) FROM anon, public;

-- ---------------------------------------------------------------------------------------------
-- 9. A case never has two payment pages that can both be paid: an unpaid page is handed out again
--    until it is provably expired. When a customer is stuck on a dead page, an administrator releases
--    it after checking with Cardcom that it was not charged. The reason is kept in the audit log.
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_release_payment_page(_case_id uuid, _note text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _reason text := btrim(COALESCE(_note, ''));
  _pages text[];
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  IF char_length(_reason) < 5 OR char_length(_reason) > 300 OR _reason ~ '[[:cntrl:]<>]' THEN
    RAISE EXCEPTION 'note required';
  END IF;
  IF EXISTS (SELECT 1 FROM public.cases WHERE id = _case_id AND payment_succeeded) THEN
    RAISE EXCEPTION 'case already paid';
  END IF;
  WITH released AS (
    UPDATE public.payment_attempts
    SET status = 'closed', failure_code = 'admin_released', updated_at = now()
    WHERE case_id = _case_id AND status IN ('open', 'failed', 'closed')
      AND COALESCE(failure_code, '') NOT IN ('admin_released', 'expired', 'create_failed', 'abandoned')
    RETURNING low_profile_id
  )
  SELECT array_agg(low_profile_id) INTO _pages FROM released;
  IF _pages IS NULL THEN
    RAISE EXCEPTION 'no open payment page';
  END IF;
  PERFORM public.log_audit('payment_page_released', 'case', _case_id::text, _case_id,
    jsonb_build_object('note', _reason, 'pages', to_jsonb(_pages)), true);
  RETURN array_length(_pages, 1);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_release_payment_page(uuid, text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.admin_release_payment_page(uuid, text) TO authenticated, service_role;
