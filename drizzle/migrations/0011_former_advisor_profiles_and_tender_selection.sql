DROP POLICY IF EXISTS "Advisors can view purchased lead client profiles" ON public.profiles;
CREATE POLICY "Advisors can view purchased lead client profiles" ON public.profiles
FOR SELECT TO authenticated USING (
  public.has_role(auth.uid(), 'advisor'::public.app_role)
  AND EXISTS (
    SELECT 1 FROM public.leads l
    JOIN public.lead_purchases lp ON lp.lead_id = l.id
    WHERE l.client_id = profiles.user_id AND lp.advisor_id = auth.uid()
  )
);

CREATE OR REPLACE FUNCTION public.protect_tender_selection()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- No signed-in user: service role or a migration. Anonymous callers have no policy on tenders.
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.selected_offer_id IS NOT NULL THEN
      RAISE EXCEPTION 'Only the customer can choose an offer';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.selected_offer_id IS DISTINCT FROM OLD.selected_offer_id THEN
    -- The customer's choice (client_tender_action runs as the case owner).
    IF EXISTS (SELECT 1 FROM public.cases WHERE id = NEW.case_id AND user_id = auth.uid()) THEN
      RETURN NEW;
    END IF;
    -- An administrator may only clear a choice, never make one.
    IF NEW.selected_offer_id IS NULL AND public.is_admin() THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Only the customer can choose an offer';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_tender_selection() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_protect_tender_selection ON public.tenders;
CREATE TRIGGER trg_protect_tender_selection
BEFORE INSERT OR UPDATE ON public.tenders
FOR EACH ROW EXECUTE FUNCTION public.protect_tender_selection();