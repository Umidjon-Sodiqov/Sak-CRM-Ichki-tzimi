-- Safely restore foreign key constraints for relationship joins in PostgREST/Supabase
-- First, clean up any orphan/invalid reference IDs in the tables to prevent foreign key constraint violations during alter.

DO $$
BEGIN
  -- 1. Restore clients references to profiles
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'clients') THEN
    UPDATE public.clients SET assigned_to = NULL WHERE assigned_to IS NOT NULL AND assigned_to NOT IN (SELECT id FROM public.profiles);
    UPDATE public.clients SET created_by = NULL WHERE created_by IS NOT NULL AND created_by NOT IN (SELECT id FROM public.profiles);
    
    ALTER TABLE IF EXISTS public.clients DROP CONSTRAINT IF EXISTS clients_assigned_to_profiles_fk;
    ALTER TABLE IF EXISTS public.clients ADD CONSTRAINT clients_assigned_to_profiles_fk FOREIGN KEY (assigned_to) REFERENCES public.profiles(id) ON DELETE SET NULL;
    
    ALTER TABLE IF EXISTS public.clients DROP CONSTRAINT IF EXISTS clients_created_by_profiles_fk;
    ALTER TABLE IF EXISTS public.clients ADD CONSTRAINT clients_created_by_profiles_fk FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;

  -- 2. Restore payments references to clients and profiles
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'payments') THEN
    UPDATE public.payments SET client_id = NULL WHERE client_id IS NOT NULL AND client_id NOT IN (SELECT id FROM public.clients);
    UPDATE public.payments SET created_by = NULL WHERE created_by IS NOT NULL AND created_by NOT IN (SELECT id FROM public.profiles);
    
    ALTER TABLE IF EXISTS public.payments DROP CONSTRAINT IF EXISTS payments_client_id_clients_fk;
    ALTER TABLE IF EXISTS public.payments ADD CONSTRAINT payments_client_id_clients_fk FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE CASCADE;
    
    ALTER TABLE IF EXISTS public.payments DROP CONSTRAINT IF EXISTS payments_created_by_profiles_fk;
    ALTER TABLE IF EXISTS public.payments ADD CONSTRAINT payments_created_by_profiles_fk FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;

  -- 3. Restore client_attachments references to clients and profiles
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'client_attachments') THEN
    UPDATE public.client_attachments SET client_id = NULL WHERE client_id IS NOT NULL AND client_id NOT IN (SELECT id FROM public.clients);
    UPDATE public.client_attachments SET uploaded_by = NULL WHERE uploaded_by IS NOT NULL AND uploaded_by NOT IN (SELECT id FROM public.profiles);
    
    ALTER TABLE IF EXISTS public.client_attachments DROP CONSTRAINT IF EXISTS client_attachments_client_id_clients_fk;
    ALTER TABLE IF EXISTS public.client_attachments ADD CONSTRAINT client_attachments_client_id_clients_fk FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE CASCADE;
    
    ALTER TABLE IF EXISTS public.client_attachments DROP CONSTRAINT IF EXISTS client_attachments_uploaded_by_profiles_fk;
    ALTER TABLE IF EXISTS public.client_attachments ADD CONSTRAINT client_attachments_uploaded_by_profiles_fk FOREIGN KEY (uploaded_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;

  -- 4. Restore client_notes references to clients and profiles
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'client_notes') THEN
    UPDATE public.client_notes SET client_id = NULL WHERE client_id IS NOT NULL AND client_id NOT IN (SELECT id FROM public.clients);
    UPDATE public.client_notes SET author_id = NULL WHERE author_id IS NOT NULL AND author_id NOT IN (SELECT id FROM public.profiles);
    
    ALTER TABLE IF EXISTS public.client_notes DROP CONSTRAINT IF EXISTS client_notes_client_id_clients_fk;
    ALTER TABLE IF EXISTS public.client_notes ADD CONSTRAINT client_notes_client_id_clients_fk FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE CASCADE;
    
    ALTER TABLE IF EXISTS public.client_notes DROP CONSTRAINT IF EXISTS client_notes_author_id_profiles_fk;
    ALTER TABLE IF EXISTS public.client_notes ADD CONSTRAINT client_notes_author_id_profiles_fk FOREIGN KEY (author_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;

  -- 5. Restore tasks references to profiles and clients
  IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'tasks') THEN
    UPDATE public.tasks SET assigned_to = NULL WHERE assigned_to IS NOT NULL AND assigned_to NOT IN (SELECT id FROM public.profiles);
    UPDATE public.tasks SET created_by = NULL WHERE created_by IS NOT NULL AND created_by NOT IN (SELECT id FROM public.profiles);
    UPDATE public.tasks SET client_id = NULL WHERE client_id IS NOT NULL AND client_id NOT IN (SELECT id FROM public.clients);
    
    ALTER TABLE IF EXISTS public.tasks DROP CONSTRAINT IF EXISTS tasks_assigned_to_profiles_fk;
    ALTER TABLE IF EXISTS public.tasks ADD CONSTRAINT tasks_assigned_to_profiles_fk FOREIGN KEY (assigned_to) REFERENCES public.profiles(id) ON DELETE SET NULL;
    
    ALTER TABLE IF EXISTS public.tasks DROP CONSTRAINT IF EXISTS tasks_created_by_profiles_fk;
    ALTER TABLE IF EXISTS public.tasks ADD CONSTRAINT tasks_created_by_profiles_fk FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
    
    ALTER TABLE IF EXISTS public.tasks DROP CONSTRAINT IF EXISTS tasks_client_id_clients_fk;
    ALTER TABLE IF EXISTS public.tasks ADD CONSTRAINT tasks_client_id_clients_fk FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE SET NULL;
  END IF;
END $$;

-- Reload schema cache to reflect the restored relationships immediately
NOTIFY pgrst, 'reload schema';
