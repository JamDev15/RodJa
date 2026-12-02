-- Rooms with past tenants can be removed without erasing their records.
ALTER TABLE "Unit" ADD COLUMN IF NOT EXISTS "removedAt" TIMESTAMP(3);

-- Repair room status: a room marked occupied with no current tenant (its
-- tenant was deleted or deactivated) is vacant. Only the status flag changes.
UPDATE "Unit" u SET "status" = 'vacant'
WHERE u."status" = 'occupied'
  AND NOT EXISTS (SELECT 1 FROM "Tenant" t WHERE t."unitId" = u.id AND t."isActive" = true AND t."deletedAt" IS NULL);
