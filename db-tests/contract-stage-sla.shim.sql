-- Throwaway LOCAL database only. No customer data or external services.
-- Roles are cluster-wide: create them only if another test database already did not.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role BYPASSRLS; END IF;
END $$;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
CREATE TYPE public.case_type AS ENUM ('new', 'refi');
CREATE TABLE public.cases(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  case_type public.case_type NOT NULL DEFAULT 'new',
  status text DEFAULT 'Draft',
  payment_succeeded boolean DEFAULT false,
  intake_complete boolean DEFAULT false,
  intake_data jsonb DEFAULT '{}'::jsonb,
  sla_started_at timestamptz,
  sla_due_at timestamptz,
  updated_at timestamptz DEFAULT now()
);
CREATE TABLE public.case_documents(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), case_id uuid, doc_type text, ai_extracted_data jsonb);
