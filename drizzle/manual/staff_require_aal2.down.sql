-- ROLLBACK. Restores the state before drizzle/manual/staff_require_aal2.sql, as built from this repository's migration history.
-- Before running drizzle/manual/staff_require_aal2.sql on the live database, save the live definitions too (docs/TEST_ENVIRONMENT.md, 'snapshot'),
-- and prefer that snapshot if it differs from this file.
BEGIN;
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT (auth.role() = 'service_role' OR (auth.uid() IS NOT NULL AND
   (_user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin'))))
 AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role);
$function$
;

CREATE OR REPLACE FUNCTION public.is_active_case_staff()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role::text IN ('advisor','mortgage_advisor','operations','supervisor')
  );
$function$
;

DROP FUNCTION IF EXISTS public.staff_session_verified();
COMMIT;
