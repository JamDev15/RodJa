-- Advanced billing rules. Additive only: new nullable/defaulted columns and
-- two new tables. Every default leaves existing accounts behaving as before.

ALTER TABLE "Account" ADD COLUMN "advancedBilling" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "BillingProfile"
  ADD COLUMN "assignedCycleBilling" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "autoReleaseDrafts" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "notifyDraftsAwaiting" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "friendlyReminderDaysBefore" INTEGER,
  ADD COLUMN "dueDateReminder" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "overdueReminderDaysAfter" INTEGER,
  ADD COLUMN "waterTiers" JSONB,
  ADD COLUMN "requireMeterBaseline" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "autoAcceptPayments" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "commissionRateBps" INTEGER,
  ADD COLUMN "commissionLabel" TEXT,
  ADD COLUMN "pettyCashFundCentavos" INTEGER,
  ADD COLUMN "pettyCashLowCentavos" INTEGER,
  ADD COLUMN "pettyCashLowNotifiedAt" TIMESTAMP(3);

ALTER TABLE "Tenant" ADD COLUMN "billingCycleKey" TEXT;

ALTER TABLE "Statement"
  ADD COLUMN "approvedAt" TIMESTAMP(3),
  ADD COLUMN "approvedBy" TEXT,
  ADD COLUMN "releaseMode" TEXT;

ALTER TABLE "RentPayment"
  ADD COLUMN "acceptedMode" TEXT,
  ADD COLUMN "reviewFlag" TEXT,
  ADD COLUMN "bankVerification" TEXT NOT NULL DEFAULT 'NOT_CHECKED',
  ADD COLUMN "bankPostedOn" DATE,
  ADD COLUMN "bankVerifiedBy" TEXT,
  ADD COLUMN "bankVerifiedAt" TIMESTAMP(3),
  ADD COLUMN "bankNote" TEXT,
  ADD COLUMN "receivedBy" TEXT,
  ADD COLUMN "depositedOn" DATE,
  ADD COLUMN "depositProofFileId" TEXT;

ALTER TABLE "MeterReading"
  ADD COLUMN "isBaseline" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "baselineStatus" TEXT,
  ADD COLUMN "photoFileId" TEXT,
  ADD COLUMN "baselineDecidedBy" TEXT,
  ADD COLUMN "baselineDecidedAt" TIMESTAMP(3);

ALTER TABLE "MasterMeterReading"
  ADD COLUMN "isBaseline" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "photoFileId" TEXT;

ALTER TABLE "WaterExcessProposal" ADD COLUMN "missedInterval" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "StatementReminderLog" (
  "id" TEXT NOT NULL,
  "statementId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StatementReminderLog_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StatementReminderLog_statementId_kind_key" ON "StatementReminderLog"("statementId", "kind");

CREATE TABLE "MeterSkip" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "propertyId" TEXT NOT NULL,
  "unitId" TEXT NOT NULL,
  "billingMonth" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "enteredBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolvedAt" TIMESTAMP(3),
  "resolvedBy" TEXT,
  CONSTRAINT "MeterSkip_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MeterSkip_unitId_billingMonth_key" ON "MeterSkip"("unitId", "billingMonth");
CREATE INDEX "MeterSkip_propertyId_billingMonth_idx" ON "MeterSkip"("propertyId", "billingMonth");
