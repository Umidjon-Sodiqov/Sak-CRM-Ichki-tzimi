-- Update tasks and client_notes tables to allow anonymous (anon) users.
-- This ensures that tasks can be loaded and created by any user without auth or permission errors.

-- 1. Make created_by in tasks and payments tables nullable to avoid NOT NULL constraint errors for anon users
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'tasks') THEN
    ALTER TABLE IF EXISTS public.tasks ALTER COLUMN created_by DROP NOT NULL;
  END IF;
  
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'payments') THEN
    ALTER TABLE IF EXISTS public.payments ALTER COLUMN created_by DROP NOT NULL;
  END IF;
END $$;

-- 2. Update tasks table RLS policies
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'tasks') THEN
    ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
    
    DROP POLICY IF EXISTS "tasks_select" ON public.tasks;
    CREATE POLICY "tasks_select" ON public.tasks FOR SELECT TO authenticated, anon USING (deleted_at IS NULL);
    
    DROP POLICY IF EXISTS "tasks_insert" ON public.tasks;
    CREATE POLICY "tasks_insert" ON public.tasks FOR INSERT TO authenticated, anon WITH CHECK (true);
    
    DROP POLICY IF EXISTS "tasks_update" ON public.tasks;
    CREATE POLICY "tasks_update" ON public.tasks FOR UPDATE TO authenticated, anon USING (deleted_at IS NULL) WITH CHECK (true);
    
    DROP POLICY IF EXISTS "tasks_delete" ON public.tasks;
    CREATE POLICY "tasks_delete" ON public.tasks FOR DELETE TO authenticated, anon USING (true);
  END IF;
END $$;

-- 3. Update client_notes table RLS policies
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'client_notes') THEN
    ALTER TABLE public.client_notes ENABLE ROW LEVEL SECURITY;
    
    DROP POLICY IF EXISTS "client_notes_select" ON public.client_notes;
    CREATE POLICY "client_notes_select" ON public.client_notes FOR SELECT TO authenticated, anon USING (deleted_at IS NULL);
    
    DROP POLICY IF EXISTS "client_notes_insert" ON public.client_notes;
    CREATE POLICY "client_notes_insert" ON public.client_notes FOR INSERT TO authenticated, anon WITH CHECK (true);
    
    DROP POLICY IF EXISTS "client_notes_update" ON public.client_notes;
    CREATE POLICY "client_notes_update" ON public.client_notes FOR UPDATE TO authenticated, anon USING (deleted_at IS NULL) WITH CHECK (true);
    
    DROP POLICY IF EXISTS "client_notes_delete" ON public.client_notes;
    CREATE POLICY "client_notes_delete" ON public.client_notes FOR DELETE TO authenticated, anon USING (true);
  END IF;
END $$;
