CREATE OR REPLACE FUNCTION public.is_active_case_staff()
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role::text IN ('advisor','mortgage_advisor','operations','supervisor')
  );
$$;
REVOKE EXECUTE ON FUNCTION public.is_active_case_staff() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_active_case_staff() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.can_manage_case(_case_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT public.is_admin() OR (
    public.is_active_case_staff()
    AND EXISTS (SELECT 1 FROM cases WHERE id = _case_id AND assigned_advisor_id = auth.uid())
  );
$$;

DROP POLICY IF EXISTS "advisor assigned cases" ON public.cases;
CREATE POLICY "advisor assigned cases" ON public.cases
  FOR SELECT TO authenticated
  USING (assigned_advisor_id = (select auth.uid()) AND (select public.is_active_case_staff()));

CREATE OR REPLACE FUNCTION public.protect_advisor_profile_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') OR public.is_admin() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.lead_credits := 0;
    NEW.rating := 0;
    NEW.subscription_tier := 'none';
    RETURN NEW;
  END IF;
  IF NEW.lead_credits IS DISTINCT FROM OLD.lead_credits
     OR NEW.rating IS DISTINCT FROM OLD.rating
     OR NEW.subscription_tier IS DISTINCT FROM OLD.subscription_tier
     OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Credits, rating and subscription can be changed only by an administrator';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_advisor_profile_fields ON public.advisor_profiles;
CREATE TRIGGER trg_protect_advisor_profile_fields
  BEFORE INSERT OR UPDATE ON public.advisor_profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_advisor_profile_fields();