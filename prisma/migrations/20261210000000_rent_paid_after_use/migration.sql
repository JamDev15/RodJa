-- Owner setting: tenants pay rent after using the period (receipts then
-- cover the period that just ended). Off by default, as before.
ALTER TABLE "Account" ADD COLUMN IF NOT EXISTS "rentPaidAfterUse" BOOLEAN NOT NULL DEFAULT false;
