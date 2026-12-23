-- Throwaway LOCAL database only. Fake rows, no customer data.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role BYPASSRLS; END IF;
END $$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
CREATE TABLE public.user_roles(user_id uuid, role text);
CREATE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin') $$;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
CREATE TABLE public.cases(id uuid PRIMARY KEY, user_id uuid, status text, payment_succeeded boolean DEFAULT false, intake_complete boolean DEFAULT false, updated_at timestamptz);
CREATE TABLE public.case_documents(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), case_id uuid, file_path text);
CREATE TABLE public.privacy_requests(user_id uuid, legal_hold boolean DEFAULT false);
CREATE TABLE public.audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), case_id uuid, created_at timestamptz);
