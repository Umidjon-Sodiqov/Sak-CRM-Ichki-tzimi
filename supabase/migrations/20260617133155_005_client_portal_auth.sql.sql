-- Add JSHR (PINFL) to clients table
ALTER TABLE clients ADD COLUMN pinfl text UNIQUE;

-- Create client_users table for client portal authentication
CREATE TABLE client_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  phone_normalized text UNIQUE,
  password_hash text NOT NULL,
  temporary_password boolean DEFAULT true,
  active boolean DEFAULT true,
  last_login timestamptz,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  CONSTRAINT client_users_client_unique UNIQUE (client_id)
);

-- Enable RLS
ALTER TABLE client_users ENABLE ROW LEVEL SECURITY;

-- RLS policies for client_users (staff only, clients cannot access)
CREATE POLICY "client_users_staff_all" ON client_users FOR ALL
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid())
  );

-- Create client_sessions for audit trail
CREATE TABLE client_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_user_id uuid NOT NULL REFERENCES client_users(id) ON DELETE CASCADE,
  ip_address text,
  user_agent text,
  login_at timestamptz DEFAULT now(),
  logout_at timestamptz,
  token_revoked boolean DEFAULT false
);

ALTER TABLE client_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "client_sessions_staff_all" ON client_sessions FOR ALL
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid())
  );

-- Update clients RLS to allow clients to view their own data
CREATE POLICY "clients_select_own" ON clients FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid())
    OR
    id = (SELECT client_id FROM client_users WHERE id = auth.uid() AND active = true LIMIT 1)
  );

-- Update payments RLS to allow clients to view their own payments
CREATE POLICY "payments_select_own" ON payments FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid())
    OR
    client_id = (SELECT client_id FROM client_users WHERE id = auth.uid() AND active = true LIMIT 1)
  );

-- Update client_attachments RLS to allow clients to view their own files
CREATE POLICY "client_attachments_select_own" ON client_attachments FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid())
    OR
    client_id = (SELECT client_id FROM client_users WHERE id = auth.uid() AND active = true LIMIT 1)
  );

-- Update client_notes RLS to allow clients to view notes on their record
CREATE POLICY "client_notes_select_own" ON client_notes FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid())
    OR
    client_id = (SELECT client_id FROM client_users WHERE id = auth.uid() AND active = true LIMIT 1)
  );

-- Storage policy for clients to access their own files
CREATE POLICY "client_files_own" ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'client-files' AND
    (
      EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid())
      OR
      (regexp_split_to_array(name, '/'))[2] = 
        (SELECT c.id::text FROM client_users cu JOIN clients c ON c.id = cu.client_id WHERE cu.id = auth.uid() LIMIT 1)
    )
  );

-- Indexes for performance
CREATE INDEX idx_client_users_client ON client_users(client_id);
CREATE INDEX idx_client_users_phone ON client_users(phone_normalized);
CREATE INDEX idx_client_sessions_user ON client_sessions(client_user_id);
CREATE INDEX idx_clients_pinfl ON clients(pinfl);
