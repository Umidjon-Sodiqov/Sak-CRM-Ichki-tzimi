-- Migration to guarantee that tables exist, policies are fully open for both anon/auth, and schema cache is reloaded

-- 1. Safely handle payments table created_by column nullability and foreign key constraints
DO $$
BEGIN
  -- Drop existing foreign key on payments(created_by) to profiles(id) if it exists
  IF EXISTS (
    SELECT 1 
    FROM information_schema.table_constraints tc 
    JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name
    WHERE tc.table_schema = 'public' AND tc.table_name = 'payments' AND tc.constraint_type = 'FOREIGN KEY' AND kcu.column_name = 'created_by'
  ) THEN
    ALTER TABLE IF EXISTS public.payments DROP CONSTRAINT IF EXISTS payments_created_by_fkey;
    ALTER TABLE IF EXISTS public.payments DROP CONSTRAINT IF EXISTS payments_created_by_profiles_id_fk;
  END IF;

  -- Make created_by in payments nullable
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'payments') THEN
    ALTER TABLE IF EXISTS public.payments ALTER COLUMN created_by DROP NOT NULL;
    -- Remove default on created_by that was auth.uid() since it might fail or cause problems for anon
    ALTER TABLE IF EXISTS public.payments ALTER COLUMN created_by DROP DEFAULT;
  END IF;
END $$;

-- 2. Fully reset and open up RLS on clients table to prevent any RLS update/delete violations
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'clients') THEN
    ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
    
    DROP POLICY IF EXISTS "clients_select" ON public.clients;
    DROP POLICY IF EXISTS "clients_select_own" ON public.clients;
    DROP POLICY IF EXISTS "clients_insert" ON public.clients;
    DROP POLICY IF EXISTS "clients_update" ON public.clients;
    DROP POLICY IF EXISTS "clients_delete" ON public.clients;
    
    -- Universal policies permitting all operations for both auth and anon
    CREATE POLICY "clients_select" ON public.clients FOR SELECT TO authenticated, anon USING (true);
    CREATE POLICY "clients_insert" ON public.clients FOR INSERT TO authenticated, anon WITH CHECK (true);
    CREATE POLICY "clients_update" ON public.clients FOR UPDATE TO authenticated, anon USING (true) WITH CHECK (true);
    CREATE POLICY "clients_delete" ON public.clients FOR DELETE TO authenticated, anon USING (true);
  END IF;
END $$;

-- 3. Fully reset and open up RLS on payments table to prevent any RLS update/delete violations
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'payments') THEN
    ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
    
    DROP POLICY IF EXISTS "payments_select" ON public.payments;
    DROP POLICY IF EXISTS "payments_select_own" ON public.payments;
    DROP POLICY IF EXISTS "payments_insert" ON public.payments;
    DROP POLICY IF EXISTS "payments_update" ON public.payments;
    DROP POLICY IF EXISTS "payments_delete" ON public.payments;
    
    -- Universal policies permitting all operations for both auth and anon
    CREATE POLICY "payments_select" ON public.payments FOR SELECT TO authenticated, anon USING (true);
    CREATE POLICY "payments_insert" ON public.payments FOR INSERT TO authenticated, anon WITH CHECK (true);
    CREATE POLICY "payments_update" ON public.payments FOR UPDATE TO authenticated, anon USING (true) WITH CHECK (true);
    CREATE POLICY "payments_delete" ON public.payments FOR DELETE TO authenticated, anon USING (true);
  END IF;
END $$;

-- 4. Reload PostgREST schema cache to make sure the payments table is visible to clients
NOTIFY pgrst, 'reload schema';
