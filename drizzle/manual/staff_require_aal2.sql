-- STAFF TWO-STEP VERIFICATION IN THE DATABASE. Manual file, deliberately outside drizzle/migrations
-- and its journal so it never runs together with the other migrations.
-- Run ONLY after the admin has enrolled an authenticator app at /admin and signed in with a code.
-- Running it earlier locks every staff member out of staff data until they enroll
-- (customers are unaffected). Recovery and rollback: docs/STAFF_MFA.md.
--
-- Staff rights (admin, advisor, mortgage_advisor, operations, supervisor) now count only in a
-- session verified with a second factor (JWT claim aal = aal2). The service role is unchanged.
-- Nothing is widened: every function returns the same answer as before or false.

CREATE OR REPLACE FUNCTION public.staff_session_verified()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT auth.role() = 'service_role' OR coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;
REVOKE EXECUTE ON FUNCTION public.staff_session_verified() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.staff_session_verified() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT (auth.role() = 'service_role' OR (auth.uid() IS NOT NULL AND
   (_user_id = auth.uid() OR (public.staff_session_verified()
     AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin')))))
 AND (_role::text NOT IN ('admin', 'advisor', 'mortgage_advisor', 'operations', 'supervisor')
      OR public.staff_session_verified())
 AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role);
$$;

CREATE OR REPLACE FUNCTION public.is_active_case_staff()
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT auth.uid() IS NOT NULL AND public.staff_session_verified() AND EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role::text IN ('advisor','mortgage_advisor','operations','supervisor')
  );
$$;
-- is_admin() and can_manage_case() call the functions above and need no change.
