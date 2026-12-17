-- Keep a valid Israeli mobile from sign-up on the profile. Invalid values are stored as null.
-- Existing phone numbers are left untouched.

CREATE OR REPLACE FUNCTION public.normalize_israeli_mobile(raw text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  WITH cleaned AS (
    SELECT regexp_replace(COALESCE(raw, ''), '[^0-9+]', '', 'g') AS v
  )
  SELECT CASE
    WHEN v ~ '^05[0-9]{8}$' THEN v
    WHEN v ~ '^\+9725[0-9]{8}$' THEN '0' || substring(v from 5)
    WHEN v ~ '^9725[0-9]{8}$' THEN '0' || substring(v from 4)
    ELSE NULL
  END
  FROM cleaned;
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, email, first_name, last_name, phone)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'first_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'last_name', ''),
    public.normalize_israeli_mobile(NEW.raw_user_meta_data->>'phone')
  );
  RETURN NEW;
END;
$$;

UPDATE public.profiles p
SET phone = public.normalize_israeli_mobile(u.raw_user_meta_data->>'phone')
FROM auth.users u
WHERE u.id = p.user_id
  AND p.phone IS NULL
  AND public.normalize_israeli_mobile(u.raw_user_meta_data->>'phone') IS NOT NULL;
