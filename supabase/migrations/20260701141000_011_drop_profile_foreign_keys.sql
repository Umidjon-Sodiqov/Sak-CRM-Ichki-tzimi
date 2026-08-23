-- Explicitly drop foreign key constraints referencing profiles or auth.users to allow seamless integration.
-- This ensures that any user (local or authenticated) can be assigned to a client without constraint errors.

-- 1. Drop profiles reference to auth.users
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'profiles') THEN
    ALTER TABLE IF EXISTS public.profiles DROP CONSTRAINT IF EXISTS profiles_id_fkey;
    ALTER TABLE IF EXISTS public.profiles DROP CONSTRAINT IF EXISTS profiles_id_auth_users_id_fk;
    
    -- Drop RLS policies and allow both authenticated and anon roles to insert/update profiles
    ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
    
    DROP POLICY IF EXISTS "profiles_select" ON public.profiles;
    CREATE POLICY "profiles_select" ON public.profiles FOR SELECT TO authenticated, anon USING (true);
    
    DROP POLICY IF EXISTS "profiles_insert" ON public.profiles;
    CREATE POLICY "profiles_insert" ON public.profiles FOR INSERT TO authenticated, anon WITH CHECK (true);
    
    DROP POLICY IF EXISTS "profiles_update" ON public.profiles;
    CREATE POLICY "profiles_update" ON public.profiles FOR UPDATE TO authenticated, anon USING (true) WITH CHECK (true);
  END IF;
END $$;

-- 2. Drop clients references to profiles
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'clients') THEN
    ALTER TABLE IF EXISTS public.clients DROP CONSTRAINT IF EXISTS clients_assigned_to_fkey;
    ALTER TABLE IF EXISTS public.clients DROP CONSTRAINT IF EXISTS clients_created_by_fkey;
    ALTER TABLE IF EXISTS public.clients DROP CONSTRAINT IF EXISTS clients_assigned_to_profiles_id_fk;
    ALTER TABLE IF EXISTS public.clients DROP CONSTRAINT IF EXISTS clients_created_by_profiles_id_fk;
    
    -- Make created_by in clients table nullable
    ALTER TABLE IF EXISTS public.clients ALTER COLUMN created_by DROP NOT NULL;
  END IF;
END $$;

-- 3. Drop other tables' constraints referencing profiles if they exist (to be safe)
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'payments') THEN
    ALTER TABLE IF EXISTS public.payments DROP CONSTRAINT IF EXISTS payments_created_by_fkey;
    ALTER TABLE IF EXISTS public.payments DROP CONSTRAINT IF EXISTS payments_client_id_fkey;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'client_attachments') THEN
    ALTER TABLE IF EXISTS public.client_attachments DROP CONSTRAINT IF EXISTS client_attachments_uploaded_by_fkey;
    ALTER TABLE IF EXISTS public.client_attachments DROP CONSTRAINT IF EXISTS client_attachments_client_id_fkey;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'client_notes') THEN
    ALTER TABLE IF EXISTS public.client_notes DROP CONSTRAINT IF EXISTS client_notes_author_id_fkey;
    ALTER TABLE IF EXISTS public.client_notes DROP CONSTRAINT IF EXISTS client_notes_client_id_fkey;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'tasks') THEN
    ALTER TABLE IF EXISTS public.tasks DROP CONSTRAINT IF EXISTS tasks_assigned_to_fkey;
    ALTER TABLE IF EXISTS public.tasks DROP CONSTRAINT IF EXISTS tasks_created_by_fkey;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'activity_logs') THEN
    ALTER TABLE IF EXISTS public.activity_logs DROP CONSTRAINT IF EXISTS activity_logs_user_id_fkey;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'sms_logs') THEN
    ALTER TABLE IF EXISTS public.sms_logs DROP CONSTRAINT IF EXISTS sms_logs_sent_by_fkey;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'user_access_keys') THEN
    ALTER TABLE IF EXISTS public.user_access_keys DROP CONSTRAINT IF EXISTS user_access_keys_user_id_fkey;
  END IF;
END $$;
