-- Migration: Remove Passport Number and JSHR (PINFL) columns from clients table as requested by user
ALTER TABLE clients DROP COLUMN IF EXISTS passport_number;
ALTER TABLE clients DROP COLUMN IF EXISTS pinfl;

-- Notify PostgREST to reload schema cache
NOTIFY pgrst, 'reload schema';
