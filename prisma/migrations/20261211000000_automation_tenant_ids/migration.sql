-- Automations can target specific tenants (null = every tenant, as before).
ALTER TABLE "Automation" ADD COLUMN IF NOT EXISTS "tenantIds" JSONB;
