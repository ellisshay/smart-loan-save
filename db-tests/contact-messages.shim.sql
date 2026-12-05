\set ON_ERROR_STOP 1
-- Local test only, dummy data. Shim for the parts of Supabase the migration uses.
create extension if not exists pgcrypto;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema auth; create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
-- has_role exactly as in supabase/migrations/20260226101149
CREATE TYPE public.app_role AS ENUM ('admin', 'moderator', 'user');
CREATE TABLE public.user_roles (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL, role public.app_role NOT NULL DEFAULT 'user', UNIQUE (user_id, role));
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role public.app_role) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role) $$;
grant execute on function public.has_role(uuid, public.app_role) to anon, authenticated;
-- Supabase grants table privileges to anon/authenticated by default; the migration must revoke them.
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
insert into auth.users values ('aaaaaaaa-0000-4000-8000-000000000001','admin@example.test'),('bbbbbbbb-0000-4000-8000-000000000002','user@example.test');
insert into public.user_roles (user_id, role) values ('aaaaaaaa-0000-4000-8000-000000000001','admin'),('bbbbbbbb-0000-4000-8000-000000000002','user');
-- Supabase also lets anon/authenticated execute new functions by default; the migration must revoke that.
alter default privileges in schema public grant execute on functions to anon, authenticated;
