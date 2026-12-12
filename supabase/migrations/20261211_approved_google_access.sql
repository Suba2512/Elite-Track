-- Restrict application access to verified users in the Super Admin-managed roster.
ALTER TABLE public.approved_users
  ADD COLUMN IF NOT EXISTS display_title TEXT;

UPDATE public.approved_users
SET role = 'principal',
    department = 'Administration',
    display_title = 'Dean',
    notes = 'Dean'
WHERE LOWER(TRIM(email)) = 'deanrd@nec.edu.in';

UPDATE public.profiles
SET role = 'principal',
    department = 'Administration',
    updated_at = NOW()
WHERE LOWER(TRIM(email)) = 'deanrd@nec.edu.in';

UPDATE public.approved_users
SET role = 'hod',
    department = 'Elite Squad Overview',
    display_title = 'Elite Squad Overview',
    notes = 'Elite Squad Overview'
WHERE LOWER(TRIM(email)) = 'ganesh@uniqshift.com';

UPDATE public.profiles
SET role = 'hod',
    department = 'Elite Squad Overview',
    updated_at = NOW()
WHERE LOWER(TRIM(email)) = 'ganesh@uniqshift.com';

INSERT INTO public.approved_users (email, role, department, notes)
VALUES
  ('25205003@nec.edu.in', 'student', NULL, 'Initial approved student roster'),
  ('25104092@nec.edu.in', 'student', NULL, 'Initial approved student roster'),
  ('25104003@nec.edu.in', 'student', NULL, 'Initial approved student roster'),
  ('25205030@nec.edu.in', 'student', NULL, 'Initial approved student roster'),
  ('25104077@nec.edu.in', 'student', NULL, 'Initial approved student roster'),
  ('25243054@nec.edu.in', 'student', NULL, 'Initial approved student roster'),
  ('25104010@nec.edu.in', 'student', NULL, 'Initial approved student roster'),
  ('25243035@nec.edu.in', 'student', NULL, 'Initial approved student roster'),
  ('25243036@nec.edu.in', 'student', NULL, 'Initial approved student roster'),
  ('25104066@nec.edu.in', 'student', NULL, 'Initial approved student roster'),
  ('25243056@nec.edu.in', 'student', NULL, 'Initial approved student roster'),
  ('25205016@nec.edu.in', 'student', NULL, 'Initial approved student roster'),
  ('25243050@nec.edu.in', 'student', NULL, 'Initial approved student roster'),
  ('25104046@nec.edu.in', 'student', NULL, 'Initial approved student roster'),
  ('25104053@nec.edu.in', 'student', NULL, 'Initial approved student roster'),
  ('25104043@nec.edu.in', 'student', NULL, 'Initial approved student roster'),
  ('25104115@nec.edu.in', 'student', NULL, 'Initial approved student roster')
ON CONFLICT (email) DO UPDATE
SET role = EXCLUDED.role,
    notes = EXCLUDED.notes;

-- Do not create application profiles for identities outside the approved roster.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER AS $$
DECLARE
  v_approved public.approved_users%ROWTYPE;
  v_name TEXT;
  v_email_verified BOOLEAN;
  v_google_provider BOOLEAN;
BEGIN
  v_email_verified := (
    NEW.email_confirmed_at IS NOT NULL
    OR COALESCE(LOWER(NEW.raw_user_meta_data->>'email_verified'), 'false') = 'true'
  );
  v_google_provider := (
    NEW.raw_app_meta_data->>'provider' = 'google'
    OR COALESCE(NEW.raw_app_meta_data->'providers', '[]'::jsonb) ? 'google'
  );

  SELECT * INTO v_approved
  FROM public.approved_users
  WHERE LOWER(TRIM(email)) = LOWER(TRIM(NEW.email));

  IF NOT FOUND OR NOT v_email_verified OR NOT v_google_provider THEN
    RETURN NEW;
  END IF;

  v_name := COALESCE(
    NULLIF(v_approved.full_name, ''),
    NULLIF(NEW.raw_user_meta_data->>'full_name', ''),
    NULLIF(NEW.raw_user_meta_data->>'name', ''),
    INITCAP(SPLIT_PART(NEW.email, '@', 1))
  );

  INSERT INTO public.profiles (
    id,
    email,
    role,
    full_name,
    avatar_url,
    department,
    batch_year,
    forum_name,
    onboarding_completed,
    whatsapp_opt_in
  ) VALUES (
    NEW.id,
    LOWER(TRIM(NEW.email)),
    v_approved.role,
    v_name,
    NEW.raw_user_meta_data->>'avatar_url',
    NULLIF(v_approved.department, ''),
    COALESCE(v_approved.batch_year, '2025 - 2029'),
    COALESCE(v_approved.forum_name, 'Elite Placement Forum'),
    v_approved.role <> 'student',
    FALSE
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp;

-- Used by the app after Google OAuth. It provisions only the current approved identity.
CREATE OR REPLACE FUNCTION public.resolve_current_user_identity()
RETURNS JSONB AS $$
DECLARE
  v_auth_user auth.users%ROWTYPE;
  v_approved public.approved_users%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_name TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_auth_user
  FROM auth.users
  WHERE id = auth.uid();

  IF NOT FOUND OR v_auth_user.email IS NULL OR NOT (
    v_auth_user.email_confirmed_at IS NOT NULL
    OR COALESCE(LOWER(v_auth_user.raw_user_meta_data->>'email_verified'), 'false') = 'true'
  ) OR NOT (
    v_auth_user.raw_app_meta_data->>'provider' = 'google'
    OR COALESCE(v_auth_user.raw_app_meta_data->'providers', '[]'::jsonb) ? 'google'
  ) THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_approved
  FROM public.approved_users
  WHERE LOWER(TRIM(email)) = LOWER(TRIM(v_auth_user.email));

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_name := COALESCE(
    NULLIF(v_approved.full_name, ''),
    NULLIF(v_auth_user.raw_user_meta_data->>'full_name', ''),
    NULLIF(v_auth_user.raw_user_meta_data->>'name', ''),
    INITCAP(SPLIT_PART(v_auth_user.email, '@', 1))
  );

  INSERT INTO public.profiles (
    id,
    email,
    role,
    full_name,
    avatar_url,
    department,
    batch_year,
    forum_name,
    onboarding_completed,
    whatsapp_opt_in
  ) VALUES (
    v_auth_user.id,
    LOWER(TRIM(v_auth_user.email)),
    v_approved.role,
    v_name,
    v_auth_user.raw_user_meta_data->>'avatar_url',
    NULLIF(v_approved.department, ''),
    COALESCE(v_approved.batch_year, '2025 - 2029'),
    COALESCE(v_approved.forum_name, 'Elite Placement Forum'),
    v_approved.role <> 'student',
    FALSE
  )
  ON CONFLICT (id) DO NOTHING;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_auth_user.id;

  IF NOT FOUND OR v_profile.role IS DISTINCT FROM v_approved.role THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'role', v_profile.role,
    'name', v_profile.full_name,
    'avatar_url', v_profile.avatar_url,
    'department', v_profile.department,
    'display_title', v_approved.display_title,
    'onboarding_completed', COALESCE(v_profile.onboarding_completed, FALSE),
    'is_active', COALESCE(v_profile.is_active, TRUE)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp;

REVOKE ALL ON FUNCTION public.resolve_current_user_identity() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_current_user_identity() TO authenticated;

-- Add a restrictive access gate without widening any table's existing permissions.
CREATE OR REPLACE FUNCTION public.is_current_user_approved()
RETURNS BOOLEAN AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM auth.users AS auth_user
    JOIN public.profiles AS profile ON profile.id = auth_user.id
    JOIN public.approved_users AS approved
      ON LOWER(TRIM(approved.email)) = LOWER(TRIM(auth_user.email))
    WHERE auth_user.id = auth.uid()
      AND (
        auth_user.email_confirmed_at IS NOT NULL
        OR COALESCE(LOWER(auth_user.raw_user_meta_data->>'email_verified'), 'false') = 'true'
      )
      AND (
        auth_user.raw_app_meta_data->>'provider' = 'google'
        OR COALESCE(auth_user.raw_app_meta_data->'providers', '[]'::jsonb) ? 'google'
      )
      AND profile.role = approved.role
      AND COALESCE(profile.is_active, TRUE)
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth, pg_temp;

REVOKE ALL ON FUNCTION public.is_current_user_approved() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_current_user_approved() TO anon, authenticated;

DO $$
DECLARE
  v_table RECORD;
BEGIN
  FOR v_table IN
    SELECT schemaname, tablename
    FROM pg_tables
    WHERE schemaname = 'public'
      AND rowsecurity = TRUE
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS approved_roster_access_gate ON %I.%I',
      v_table.schemaname,
      v_table.tablename
    );
    EXECUTE format(
      'CREATE POLICY approved_roster_access_gate ON %I.%I AS RESTRICTIVE FOR ALL TO PUBLIC USING (public.is_current_user_approved()) WITH CHECK (public.is_current_user_approved())',
      v_table.schemaname,
      v_table.tablename
    );
  END LOOP;
END;
$$;
