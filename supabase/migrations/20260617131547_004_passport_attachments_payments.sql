/*
# Add passport, attachments, and payments support

## Changes

### 1. clients table
- `passport_number` (text, nullable) — client passport/ID document number

### 2. New table: client_attachments
Files attached to a client (passport scan, contract, etc.)
- id, client_id FK, uploaded_by FK
- file_name, file_url, storage_path, file_type, file_size
- deleted_at (soft delete), created_at

### 3. New table: payments
Revenue/payment records linked to clients.
- id, client_id FK, created_by FK
- amount (numeric, not null), payment_date (timestamptz)
- description, payment_type (cash/card/transfer/other)
- deleted_at (soft delete), created_at, updated_at

## Security
- RLS enabled on all new tables
- client_attachments: authenticated users can read/insert; owner or admin can delete
- payments: authenticated users can read/insert; admin can delete
*/

-- Add passport_number to clients
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'clients' AND column_name = 'passport_number'
  ) THEN
    ALTER TABLE public.clients ADD COLUMN passport_number text;
  END IF;
END $$;

-- ============================================================
-- CLIENT ATTACHMENTS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.client_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  file_name text NOT NULL,
  file_url text NOT NULL,
  storage_path text,
  file_type text,
  file_size bigint,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.client_attachments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ca_select" ON public.client_attachments;
CREATE POLICY "ca_select" ON public.client_attachments FOR SELECT
  TO authenticated USING (deleted_at IS NULL);

DROP POLICY IF EXISTS "ca_insert" ON public.client_attachments;
CREATE POLICY "ca_insert" ON public.client_attachments FOR INSERT
  TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "ca_update" ON public.client_attachments;
CREATE POLICY "ca_update" ON public.client_attachments FOR UPDATE
  TO authenticated USING (deleted_at IS NULL) WITH CHECK (true);

DROP POLICY IF EXISTS "ca_delete" ON public.client_attachments;
CREATE POLICY "ca_delete" ON public.client_attachments FOR DELETE
  TO authenticated USING (
    auth.uid() = uploaded_by OR
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('super_admin','admin'))
  );

CREATE INDEX IF NOT EXISTS idx_ca_client_id ON public.client_attachments(client_id) WHERE deleted_at IS NULL;

-- ============================================================
-- PAYMENTS
-- ============================================================
DO $$ BEGIN
  CREATE TYPE payment_type AS ENUM ('cash', 'card', 'transfer', 'other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  amount numeric(15,2) NOT NULL CHECK (amount > 0),
  payment_date timestamptz NOT NULL DEFAULT now(),
  description text,
  payment_type payment_type NOT NULL DEFAULT 'cash',
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "payments_select" ON public.payments;
CREATE POLICY "payments_select" ON public.payments FOR SELECT
  TO authenticated USING (deleted_at IS NULL);

DROP POLICY IF EXISTS "payments_insert" ON public.payments;
CREATE POLICY "payments_insert" ON public.payments FOR INSERT
  TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "payments_update" ON public.payments;
CREATE POLICY "payments_update" ON public.payments FOR UPDATE
  TO authenticated USING (deleted_at IS NULL) WITH CHECK (true);

DROP POLICY IF EXISTS "payments_delete" ON public.payments;
CREATE POLICY "payments_delete" ON public.payments FOR DELETE
  TO authenticated USING (
    auth.uid() = created_by OR
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('super_admin','admin'))
  );

CREATE INDEX IF NOT EXISTS idx_payments_client_id ON public.payments(client_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_payments_date ON public.payments(payment_date) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_payments_created_by ON public.payments(created_by);

-- updated_at trigger for payments
DO $$ BEGIN
  CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.payments
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Storage bucket for client files
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('client-files', 'client-files', false, 52428800)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "client_files_select" ON storage.objects;
CREATE POLICY "client_files_select" ON storage.objects FOR SELECT
  TO authenticated USING (bucket_id = 'client-files');

DROP POLICY IF EXISTS "client_files_insert" ON storage.objects;
CREATE POLICY "client_files_insert" ON storage.objects FOR INSERT
  TO authenticated WITH CHECK (bucket_id = 'client-files');

DROP POLICY IF EXISTS "client_files_delete" ON storage.objects;
CREATE POLICY "client_files_delete" ON storage.objects FOR DELETE
  TO authenticated USING (bucket_id = 'client-files');
