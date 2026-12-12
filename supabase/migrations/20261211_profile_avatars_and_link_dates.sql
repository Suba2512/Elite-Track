BEGIN;

ALTER TABLE public.coding_profiles
  ADD COLUMN IF NOT EXISTS profile_linked_at TIMESTAMPTZ;

UPDATE public.coding_profiles
SET profile_linked_at = COALESCE(created_at, NOW())
WHERE profile_linked_at IS NULL;

ALTER TABLE public.coding_profiles
  ALTER COLUMN profile_linked_at SET DEFAULT NOW(),
  ALTER COLUMN profile_linked_at SET NOT NULL;

CREATE OR REPLACE FUNCTION public.set_coding_profile_linked_at()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.profile_linked_at := NOW();
  ELSIF NEW.handle_or_url IS DISTINCT FROM OLD.handle_or_url THEN
    NEW.profile_linked_at := NOW();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_a_coding_profile_linked_at ON public.coding_profiles;
CREATE TRIGGER trg_a_coding_profile_linked_at
BEFORE INSERT OR UPDATE OF handle_or_url ON public.coding_profiles
FOR EACH ROW EXECUTE FUNCTION public.set_coding_profile_linked_at();

CREATE OR REPLACE FUNCTION public.prevent_coding_profile_link_date_tampering()
RETURNS TRIGGER AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND NEW.profile_linked_at IS DISTINCT FROM OLD.profile_linked_at
     AND NEW.handle_or_url IS NOT DISTINCT FROM OLD.handle_or_url THEN
    RAISE EXCEPTION 'Access Denied: Profile link date is controlled by the database';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_b_protect_coding_profile_linked_at ON public.coding_profiles;
CREATE TRIGGER trg_b_protect_coding_profile_linked_at
BEFORE UPDATE ON public.coding_profiles
FOR EACH ROW EXECUTE FUNCTION public.prevent_coding_profile_link_date_tampering();

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'user-avatars',
  'user-avatars',
  TRUE,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "User avatars are viewable by owner" ON storage.objects;
CREATE POLICY "User avatars are viewable by owner"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'user-avatars' AND (storage.foldername(name))[1] = auth.uid()::TEXT);

DROP POLICY IF EXISTS "Users can upload their own avatars" ON storage.objects;
CREATE POLICY "Users can upload their own avatars"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'user-avatars' AND (storage.foldername(name))[1] = auth.uid()::TEXT);

DROP POLICY IF EXISTS "Users can update their own avatars" ON storage.objects;
CREATE POLICY "Users can update their own avatars"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'user-avatars' AND (storage.foldername(name))[1] = auth.uid()::TEXT)
WITH CHECK (bucket_id = 'user-avatars' AND (storage.foldername(name))[1] = auth.uid()::TEXT);

DROP POLICY IF EXISTS "Users can delete their own avatars" ON storage.objects;
CREATE POLICY "Users can delete their own avatars"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'user-avatars' AND (storage.foldername(name))[1] = auth.uid()::TEXT);

COMMIT;
