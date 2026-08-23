/*
# Storage buckets and usage warning support

Adds the missing `client-files` bucket, keeps files private, and exposes a
small RPC for the app to show a low-storage warning.
*/

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES
  ('client-files', 'client-files', false, null)
ON CONFLICT (id) DO UPDATE SET public = false;

DROP POLICY IF EXISTS "client_files_select" ON storage.objects;
CREATE POLICY "client_files_select" ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'client-files');

DROP POLICY IF EXISTS "client_files_insert" ON storage.objects;
CREATE POLICY "client_files_insert" ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'client-files');

DROP POLICY IF EXISTS "client_files_update" ON storage.objects;
CREATE POLICY "client_files_update" ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'client-files');

DROP POLICY IF EXISTS "client_files_delete" ON storage.objects;
CREATE POLICY "client_files_delete" ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'client-files');

CREATE OR REPLACE FUNCTION public.get_storage_usage()
RETURNS bigint
LANGUAGE sql
SECURITY DEFINER
SET search_path = storage, public
AS $$
  SELECT COALESCE(SUM((metadata->>'size')::bigint), 0)
  FROM storage.objects
  WHERE bucket_id IN ('client-files', 'drive', 'documents');
$$;

GRANT EXECUTE ON FUNCTION public.get_storage_usage() TO authenticated;

INSERT INTO public.settings (key, value, category)
VALUES ('storage_quota_bytes', '1073741824', 'storage')
ON CONFLICT (key) DO NOTHING;
