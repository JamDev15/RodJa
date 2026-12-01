-- Activity history: who added, changed or removed what, per account.
-- Deleted tenants go to a trash and can be restored (nothing is erased).
-- Additive only.
CREATE TABLE "ActivityLog" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "recordId" TEXT,
    "label" TEXT,
    "changes" JSONB,
    "count" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ActivityLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ActivityLog_accountId_createdAt_idx" ON "ActivityLog"("accountId", "createdAt");
CREATE INDEX "ActivityLog_accountId_model_recordId_idx" ON "ActivityLog"("accountId", "model", "recordId");

ALTER TABLE "Tenant" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "Tenant" ADD COLUMN "deletedById" TEXT;
ALTER TABLE "Tenant" ADD COLUMN "deletedWasActive" BOOLEAN;
