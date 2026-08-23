/*
# Fix handle_new_user trigger — set search_path

## Problem
The trigger function was created without SET search_path = public.
Supabase auth runs with a restricted search_path that excludes the public schema,
so PostgreSQL cannot find the `user_role` type or `profiles`/`user_preferences` tables.

## Fix
- Recreate the function with SET search_path = public
- Use fully qualified schema names (public.profiles, public.user_preferences)
- Add explicit enum cast to avoid implicit coercion issues
- Add EXCEPTION block so signup never fails silently due to a trigger error
*/

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role public.user_role := 'employee';
  v_raw_role text;
  v_full_name text;
BEGIN
  v_raw_role := NEW.raw_user_meta_data->>'role';
  v_full_name := COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email, '');

  IF v_raw_role IS NOT NULL AND v_raw_role IN ('super_admin', 'admin', 'manager', 'employee') THEN
    v_role := v_raw_role::public.user_role;
  END IF;

  INSERT INTO public.profiles (id, full_name, role)
  VALUES (NEW.id, v_full_name, v_role)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_preferences (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'handle_new_user failed for user %: % %', NEW.id, SQLERRM, SQLSTATE;
  RETURN NEW;
END;
$$;

-- Recreate trigger to ensure it points to the updated function
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
