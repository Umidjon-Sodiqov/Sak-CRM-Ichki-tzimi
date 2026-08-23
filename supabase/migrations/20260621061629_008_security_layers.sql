-- =====================================================================
-- Layer 3: Device Authorization
-- =====================================================================
CREATE TABLE IF NOT EXISTS approved_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  fingerprint TEXT NOT NULL,
  device_name TEXT,
  browser TEXT,
  os TEXT,
  screen_resolution TEXT,
  timezone TEXT,
  ip_address TEXT,
  user_agent TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'blocked', 'revoked')),
  approved_by UUID REFERENCES auth.users(id),
  first_login_at TIMESTAMPTZ DEFAULT NOW(),
  last_login_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, fingerprint)
);

CREATE INDEX IF NOT EXISTS idx_approved_devices_user ON approved_devices(user_id);
CREATE INDEX IF NOT EXISTS idx_approved_devices_fingerprint ON approved_devices(fingerprint);
CREATE INDEX IF NOT EXISTS idx_approved_devices_status ON approved_devices(status);

-- =====================================================================
-- Layer 1: Access Key Rate Limiting
-- =====================================================================
CREATE TABLE IF NOT EXISTS access_key_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ip_address TEXT NOT NULL,
  success BOOLEAN NOT NULL DEFAULT false,
  user_agent TEXT,
  attempted_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_access_key_attempts_ip ON access_key_attempts(ip_address, attempted_at);

-- =====================================================================
-- Security Audit Logs
-- =====================================================================
CREATE TABLE IF NOT EXISTS security_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  resource TEXT,
  ip_address TEXT,
  device_fingerprint TEXT,
  status TEXT,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_security_audit_logs_user ON security_audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_security_audit_logs_action ON security_audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_security_audit_logs_created ON security_audit_logs(created_at DESC);

-- =====================================================================
-- RLS Policies
-- =====================================================================
ALTER TABLE approved_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE access_key_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_audit_logs ENABLE ROW LEVEL SECURITY;

-- approved_devices: users see own, admins see all
CREATE POLICY "select_own_devices" ON approved_devices FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid() OR
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('super_admin', 'admin'))
  );

CREATE POLICY "insert_devices" ON approved_devices FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "admin_update_devices" ON approved_devices FOR UPDATE
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('super_admin', 'admin'))
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('super_admin', 'admin'))
  );

CREATE POLICY "admin_delete_devices" ON approved_devices FOR DELETE
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('super_admin', 'admin'))
  );

-- access_key_attempts: admins read only (inserts from edge functions)
CREATE POLICY "admin_select_attempts" ON access_key_attempts FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('super_admin', 'admin'))
  );

-- security_audit_logs: admins read only
CREATE POLICY "admin_select_audit_logs" ON security_audit_logs FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('super_admin', 'admin'))
  );

-- =====================================================================
-- Auto-update updated_at trigger for approved_devices
-- =====================================================================
CREATE OR REPLACE FUNCTION update_approved_devices_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_approved_devices_updated_at
  BEFORE UPDATE ON approved_devices
  FOR EACH ROW EXECUTE FUNCTION update_approved_devices_updated_at();
