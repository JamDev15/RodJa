-- Household members can get their own tenant-portal login and reminders.
-- Additive only: existing household records keep portal access off.
ALTER TABLE "Occupant" ADD COLUMN "email" TEXT;
ALTER TABLE "Occupant" ADD COLUMN "portalEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Occupant" ADD COLUMN "portalPin" TEXT;
ALTER TABLE "Occupant" ADD COLUMN "notifyEmail" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Occupant" ADD COLUMN "notifySms" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Occupant" ADD COLUMN "lastLoginAt" TIMESTAMP(3);
-- A phone number can open only one portal login.
CREATE UNIQUE INDEX "Occupant_portal_phone_key" ON "Occupant"("phone") WHERE "portalEnabled" = true;

-- Room channels: a channel tied to one room keeps its members in sync with
-- whoever lives there.
ALTER TABLE "Channel" ADD COLUMN "unitId" TEXT;
CREATE UNIQUE INDEX "Channel_unitId_key" ON "Channel"("unitId");
