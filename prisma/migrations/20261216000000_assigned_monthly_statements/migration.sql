ALTER TABLE "BillingProfile" ADD COLUMN "assignedMonthlyStart" TEXT;
ALTER TABLE "Tenant" ADD COLUMN "statementCycleKey" TEXT;
ALTER TABLE "Statement" ADD COLUMN "scheduledMonthly" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "approvedAt" TIMESTAMP(3), ADD COLUMN "approvedBy" TEXT;
