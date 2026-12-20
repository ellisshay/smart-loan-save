-- 1. Document verification results come only from the server-side analysis or an administrator.
CREATE OR REPLACE FUNCTION public.protect_document_verification()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    NEW.ai_extracted_data := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_document_verification ON public.case_documents;
CREATE TRIGGER trg_protect_document_verification
BEFORE INSERT ON public.case_documents
FOR EACH ROW EXECUTE FUNCTION public.protect_document_verification();

-- 2. Offers: an advisor keeps access to own offers only while holding the advisor role.
DROP POLICY IF EXISTS "Advisors can view own offers" ON public.offers;
CREATE POLICY "Advisors can view own offers" ON public.offers
FOR SELECT TO authenticated USING (
  (auth.uid() = advisor_id AND public.has_role(auth.uid(), 'advisor'::public.app_role))
  OR public.is_admin()
  OR EXISTS (SELECT 1 FROM public.leads WHERE leads.id = offers.lead_id AND leads.client_id = auth.uid())
);

DROP POLICY IF EXISTS "Advisors can update own offers" ON public.offers;
CREATE POLICY "Advisors can update own offers" ON public.offers
FOR UPDATE TO authenticated
USING ((auth.uid() = advisor_id AND public.has_role(auth.uid(), 'advisor'::public.app_role)) OR public.is_admin())
WITH CHECK ((auth.uid() = advisor_id AND public.has_role(auth.uid(), 'advisor'::public.app_role)) OR public.is_admin());

-- 3. Purchases and purchased leads: same rule.
DROP POLICY IF EXISTS "Advisors can view own purchases" ON public.lead_purchases;
CREATE POLICY "Advisors can view own purchases" ON public.lead_purchases
FOR SELECT TO authenticated USING (
  (auth.uid() = advisor_id AND public.has_role(auth.uid(), 'advisor'::public.app_role))
  OR public.is_admin()
);

CREATE OR REPLACE FUNCTION public.has_purchased_lead(_advisor_id uuid, _lead_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
 SELECT (auth.role() = 'service_role' OR (auth.uid() IS NOT NULL AND (_advisor_id = auth.uid() OR public.is_admin())))
 AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _advisor_id AND role = 'advisor'::public.app_role)
 AND EXISTS (SELECT 1 FROM public.lead_purchases WHERE advisor_id = _advisor_id AND lead_id = _lead_id);
$$;