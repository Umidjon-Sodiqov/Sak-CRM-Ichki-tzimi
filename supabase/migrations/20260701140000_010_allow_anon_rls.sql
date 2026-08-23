-- Safe RLS Updates script that checks for table existence before creating/dropping policies.
-- This ensures no errors are thrown even if some tables haven't been created yet.

-- 1. clients table RLS update
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'clients') THEN
    ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "clients_select" ON public.clients;
    CREATE POLICY "clients_select" ON public.clients FOR SELECT TO authenticated, anon USING (deleted_at IS NULL);
    
    DROP POLICY IF EXISTS "clients_insert" ON public.clients;
    CREATE POLICY "clients_insert" ON public.clients FOR INSERT TO authenticated, anon WITH CHECK (true);
    
    DROP POLICY IF EXISTS "clients_update" ON public.clients;
    CREATE POLICY "clients_update" ON public.clients FOR UPDATE TO authenticated, anon USING (deleted_at IS NULL) WITH CHECK (true);
    
    DROP POLICY IF EXISTS "clients_delete" ON public.clients;
    CREATE POLICY "clients_delete" ON public.clients FOR DELETE TO authenticated, anon USING (true);
  END IF;
END $$;

-- 2. payments table RLS update
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'payments') THEN
    ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "payments_select" ON public.payments;
    CREATE POLICY "payments_select" ON public.payments FOR SELECT TO authenticated, anon USING (deleted_at IS NULL);
    
    DROP POLICY IF EXISTS "payments_insert" ON public.payments;
    CREATE POLICY "payments_insert" ON public.payments FOR INSERT TO authenticated, anon WITH CHECK (true);
    
    DROP POLICY IF EXISTS "payments_update" ON public.payments;
    CREATE POLICY "payments_update" ON public.payments FOR UPDATE TO authenticated, anon USING (deleted_at IS NULL) WITH CHECK (true);
    
    DROP POLICY IF EXISTS "payments_delete" ON public.payments;
    CREATE POLICY "payments_delete" ON public.payments FOR DELETE TO authenticated, anon USING (true);
  END IF;
END $$;

-- 3. activity_logs table RLS update
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'activity_logs') THEN
    ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "activity_logs_select" ON public.activity_logs;
    CREATE POLICY "activity_logs_select" ON public.activity_logs FOR SELECT TO authenticated, anon USING (true);
    
    DROP POLICY IF EXISTS "activity_logs_insert" ON public.activity_logs;
    CREATE POLICY "activity_logs_insert" ON public.activity_logs FOR INSERT TO authenticated, anon WITH CHECK (true);
  END IF;
END $$;

-- 4. client_attachments table RLS update
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'client_attachments') THEN
    ALTER TABLE public.client_attachments ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "ca_select" ON public.client_attachments;
    CREATE POLICY "ca_select" ON public.client_attachments FOR SELECT TO authenticated, anon USING (deleted_at IS NULL);
    
    DROP POLICY IF EXISTS "ca_insert" ON public.client_attachments;
    CREATE POLICY "ca_insert" ON public.client_attachments FOR INSERT TO authenticated, anon WITH CHECK (true);
    
    DROP POLICY IF EXISTS "ca_update" ON public.client_attachments;
    CREATE POLICY "ca_update" ON public.client_attachments FOR UPDATE TO authenticated, anon USING (deleted_at IS NULL) WITH CHECK (true);
    
    DROP POLICY IF EXISTS "ca_delete" ON public.client_attachments;
    CREATE POLICY "ca_delete" ON public.client_attachments FOR DELETE TO authenticated, anon USING (true);
  END IF;
END $$;

-- 5. Storage policies for client-files bucket
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'storage' AND tablename = 'objects') THEN
    DROP POLICY IF EXISTS "client_files_select" ON storage.objects;
    CREATE POLICY "client_files_select" ON storage.objects FOR SELECT TO authenticated, anon USING (bucket_id = 'client-files');
    
    DROP POLICY IF EXISTS "client_files_insert" ON storage.objects;
    CREATE POLICY "client_files_insert" ON storage.objects FOR INSERT TO authenticated, anon WITH CHECK (bucket_id = 'client-files');
    
    DROP POLICY IF EXISTS "client_files_delete" ON storage.objects;
    CREATE POLICY "client_files_delete" ON storage.objects FOR DELETE TO authenticated, anon USING (bucket_id = 'client-files');
  END IF;
END $$;
