-- Network restriction settings
INSERT INTO settings (key, value, category) VALUES
  ('network_restriction_enabled', 'true', 'security'),
  ('allowed_ip_ranges', '["192.168.", "10.", "172.16.", "localhost", "127.0.0.1"]', 'security')
ON CONFLICT (key) DO NOTHING;

-- Network access logs
CREATE TABLE network_access_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ip_address text NOT NULL,
  user_agent text,
  is_allowed boolean NOT NULL,
  blocked_reason text,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE network_access_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "network_logs_admin" ON network_access_logs FOR ALL
  TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('super_admin', 'admin')));

CREATE INDEX idx_network_logs_created ON network_access_logs(created_at DESC);
