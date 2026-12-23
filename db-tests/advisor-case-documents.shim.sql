-- Throwaway LOCAL database only. No customer data or external services.
-- Minimal copies of the production objects the advisor document rules depend on.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role BYPASSRLS; END IF;
END $$;
CREATE SCHEMA auth;
CREATE SCHEMA storage;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claim.role', true) $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
GRANT USAGE ON SCHEMA public, auth, storage TO anon, authenticated, service_role;

CREATE TYPE public.app_role AS ENUM ('admin', 'user', 'advisor', 'mortgage_advisor', 'operations', 'supervisor');
CREATE TABLE public.user_roles(user_id uuid, role public.app_role);
GRANT SELECT ON public.user_roles TO authenticated;

-- has_role / is_admin as in drizzle/migrations/0008.
CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT (auth.role() = 'service_role' OR (auth.uid() IS NOT NULL AND
   (_user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin'))))
 AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role);
$$;
CREATE FUNCTION public.is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT CASE WHEN auth.uid() IS NULL THEN false ELSE public.has_role(auth.uid(), 'admin') END;
$$;

-- Placeholder; drizzle/migrations/0009 replaces it with the production definition.
CREATE FUNCTION public.can_manage_case(_case_id uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
GRANT EXECUTE ON FUNCTION public.can_manage_case(uuid) TO authenticated;

CREATE TABLE public.cases(id uuid PRIMARY KEY, user_id uuid, assigned_advisor_id uuid);
GRANT SELECT ON public.cases TO authenticated;
ALTER TABLE public.cases ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_cases ON public.cases FOR SELECT USING (user_id = auth.uid() OR public.is_admin());

-- 0009 touches advisor_profiles; give it the columns it reads.
CREATE TABLE public.advisor_profiles(user_id uuid, lead_credits int, rating numeric, subscription_tier text);

CREATE TABLE public.case_documents(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), case_id uuid, file_path text);
GRANT SELECT ON public.case_documents TO authenticated;
ALTER TABLE public.case_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own docs" ON public.case_documents FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.cases WHERE cases.id = case_documents.case_id AND (cases.user_id = auth.uid() OR public.is_admin())));

-- storage.objects and storage.foldername as Supabase defines them.
CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text, name text);
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO authenticated;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE _parts text[]; BEGIN SELECT string_to_array(name, '/') INTO _parts; RETURN _parts[1:array_length(_parts,1)-1]; END $$;
CREATE POLICY "Users can view own case docs" ON storage.objects FOR SELECT USING (
  bucket_id = 'case-documents' AND (auth.uid()::text = (storage.foldername(name))[1] OR public.is_admin()));
CREATE POLICY "Users can upload own case docs" ON storage.objects FOR INSERT WITH CHECK (
  bucket_id = 'case-documents' AND auth.uid()::text = (storage.foldername(name))[1]);
-- The policy 0016 replaces, exactly as in production.
CREATE POLICY "tender files staff" ON storage.objects FOR ALL TO authenticated
USING (bucket_id='case-documents' AND (storage.foldername(name))[1]='tender' AND public.can_manage_case(((storage.foldername(name))[2])::uuid))
WITH CHECK (bucket_id='case-documents' AND (storage.foldername(name))[1]='tender' AND public.can_manage_case(((storage.foldername(name))[2])::uuid));

CREATE TABLE public.audit_log(user_id uuid, role text, case_id uuid, action text, object_type text, object_id text, metadata jsonb, success boolean);
-- log_audit as in drizzle/migrations/0008.
CREATE FUNCTION public.log_audit(_action text, _object_type text DEFAULT NULL, _object_id text DEFAULT NULL, _case_id uuid DEFAULT NULL, _metadata jsonb DEFAULT '{}'::jsonb, _success boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'auth required'; END IF;
 IF _case_id IS NOT NULL AND NOT public.can_manage_case(_case_id) AND NOT EXISTS
   (SELECT 1 FROM public.cases WHERE id = _case_id AND user_id = auth.uid()) THEN
   RAISE EXCEPTION 'Access denied';
 END IF;
 INSERT INTO public.audit_log(user_id, case_id, action, object_type, object_id, metadata, success)
 VALUES (auth.uid(), _case_id, left(_action,64), _object_type, _object_id, COALESCE(_metadata,'{}'::jsonb), _success);
END;
$$;
