-- Add payment_status to payments table
ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'paid'
    CHECK (payment_status IN ('pending', 'paid'));

-- Index for filtering by status
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(payment_status) WHERE deleted_at IS NULL;
