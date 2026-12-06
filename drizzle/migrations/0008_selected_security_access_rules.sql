CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT (auth.role() = 'service_role' OR (auth.uid() IS NOT NULL AND
   (_user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin'))))
 AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role);
$$;
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT CASE WHEN auth.uid() IS NULL THEN false ELSE public.has_role(auth.uid(), 'admin') END;
$$;
ALTER POLICY "Advisors can view open leads" ON public.leads TO authenticated;
ALTER POLICY "Advisors can view purchased leads" ON public.leads TO authenticated;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.has_purchased_lead(_advisor_id uuid, _lead_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT (auth.role() = 'service_role' OR (auth.uid() IS NOT NULL AND (_advisor_id = auth.uid() OR public.is_admin())))
 AND EXISTS (SELECT 1 FROM public.lead_purchases WHERE advisor_id = _advisor_id AND lead_id = _lead_id);
$$;
REVOKE EXECUTE ON FUNCTION public.has_purchased_lead(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_purchased_lead(uuid, uuid) TO authenticated, service_role;
ALTER POLICY "Users can create own cases" ON public.cases TO authenticated
WITH CHECK (auth.uid() = user_id AND status = 'Draft' AND payment_succeeded = false
 AND intake_complete = false AND sla_started_at IS NULL AND sla_due_at IS NULL
 AND assigned_advisor_id IS NULL AND ai_analysis IS NULL AND emails_sent = '{}'::jsonb);
ALTER POLICY "Users can upload own docs" ON public.case_documents TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.cases c WHERE c.id = case_id AND c.user_id = auth.uid())
 AND split_part(file_path, '/', 1) = auth.uid()::text AND split_part(file_path, '/', 2) = case_id::text
 AND file_path !~ '(^|/)\.{1,2}(/|$)');
ALTER POLICY "Advisors can insert offers" ON public.offers TO authenticated
WITH CHECK (public.is_admin() OR (auth.uid() = advisor_id AND public.has_role(auth.uid(), 'advisor')
 AND public.has_purchased_lead(auth.uid(), lead_id) AND status = 'pending'));
CREATE OR REPLACE FUNCTION public.protect_offer_selection()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF auth.role() = 'service_role' OR public.is_admin() THEN RETURN NEW; END IF;
 IF TG_OP = 'UPDATE' THEN
   IF NEW.advisor_id IS DISTINCT FROM OLD.advisor_id OR NEW.lead_id IS DISTINCT FROM OLD.lead_id THEN
     RAISE EXCEPTION 'Offer ownership cannot be changed';
   END IF;
   IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'accepted' THEN
     RAISE EXCEPTION 'Offer selection requires client approval';
   END IF;
 ELSIF NEW.status = 'accepted' THEN
   RAISE EXCEPTION 'Offer selection requires client approval';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER protect_offer_selection BEFORE INSERT OR UPDATE ON public.offers
FOR EACH ROW EXECUTE FUNCTION public.protect_offer_selection();
CREATE OR REPLACE FUNCTION public.log_audit(_action text, _object_type text DEFAULT NULL, _object_id text DEFAULT NULL, _case_id uuid DEFAULT NULL, _metadata jsonb DEFAULT '{}'::jsonb, _success boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'auth required'; END IF;
 IF _case_id IS NOT NULL AND NOT public.can_manage_case(_case_id) AND NOT EXISTS
   (SELECT 1 FROM public.cases WHERE id = _case_id AND user_id = auth.uid()) THEN
   RAISE EXCEPTION 'Access denied';
 END IF;
 INSERT INTO public.audit_log(user_id, role, case_id, action, object_type, object_id, metadata, success)
 VALUES (auth.uid(), (SELECT string_agg(role::text, ',') FROM public.user_roles WHERE user_id = auth.uid()),
 _case_id, left(_action,64), _object_type, _object_id, COALESCE(_metadata,'{}'::jsonb), _success);
END;
$$;
DO $outer$
DECLARE j record; endpoint text;
BEGIN
 FOR j IN SELECT jobid, command FROM cron.job WHERE jobname = 'fetch-market-rates-daily' LOOP
   IF NOT EXISTS (SELECT 1 FROM public.internal_job_tokens WHERE name = 'cron') THEN
     RAISE EXCEPTION 'Existing private cron credential required';
   END IF;
   endpoint := substring(j.command from 'url:=''([^'']+)''');
   IF endpoint IS NULL THEN RAISE EXCEPTION 'Scheduler endpoint not found'; END IF;
   PERFORM cron.alter_job(j.jobid, command := format($job$
     SELECT net.http_post(url := %L,
       headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',
         (SELECT token FROM public.internal_job_tokens WHERE name = 'cron')),
       body := '{}'::jsonb);
   $job$, endpoint));
 END LOOP;
END;
$outer$;