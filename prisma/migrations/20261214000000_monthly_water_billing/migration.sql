ALTER TABLE "MeterReading"
  ADD COLUMN "billingMonth" TEXT,
  ADD COLUMN "previousValue" DECIMAL(12,3),
  ADD COLUMN "rateCentavos" INTEGER,
  ADD COLUMN "billingNote" TEXT;

CREATE UNIQUE INDEX "MeterReading_active_month_key"
  ON "MeterReading" ("unitId", "billingMonth")
  WHERE "status" = 'ACTIVE' AND "billingMonth" IS NOT NULL;
