-- Which Monthly Bill Tracker months a tenant's payment covers (null for older payments).
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "ledgerIds" JSONB;
