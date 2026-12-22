-- Review of #83: two requests with the same request_id could both find the row while it was pending
-- and both send the email. The notification is now claimed atomically: one UPDATE that only one request
-- can win, because Postgres rechecks the WHERE clause after the row lock is released.
-- Additive and safe to rerun. Apply after 20261205120000_contact_messages.sql.

-- 'sending' = claimed by one request; nobody else sends while it holds the claim.
ALTER TABLE public.contact_messages DROP CONSTRAINT IF EXISTS contact_messages_notify_status_check;
ALTER TABLE public.contact_messages ADD CONSTRAINT contact_messages_notify_status_check
  CHECK (notify_status IN ('pending', 'sending', 'sent', 'failed'));
ALTER TABLE public.contact_messages ADD COLUMN IF NOT EXISTS notify_claimed_at timestamptz;

-- Returns the attempt number when this caller won the claim, NULL otherwise (already sent, being sent
-- by another request, or out of attempts). A claim older than 5 minutes (a crashed request) can be taken again.
CREATE OR REPLACE FUNCTION public.claim_contact_notify(_id uuid, _max_attempts integer DEFAULT 5)
RETURNS integer
LANGUAGE sql
SET search_path = public
AS $$
  UPDATE public.contact_messages
     SET notify_status = 'sending', notify_attempts = notify_attempts + 1,
         notify_claimed_at = now(), updated_at = now()
   WHERE id = _id
     AND notify_attempts < _max_attempts
     AND (notify_status IN ('pending', 'failed')
          OR (notify_status = 'sending' AND notify_claimed_at < now() - interval '5 minutes'))
  RETURNING notify_attempts;
$$;

-- Only the server function (service role) may claim. Not the browser, not signed-in users.
REVOKE ALL ON FUNCTION public.claim_contact_notify(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_contact_notify(uuid, integer) TO service_role;
