-- Utility billing options per property (setup style, per-head water,
-- electricity provider name, electricity by sub-meter). Additive only:
-- existing properties keep the Dawson setup and nothing they do changes.
ALTER TABLE "BillingProfile"
    ADD COLUMN "setupStyle" TEXT NOT NULL DEFAULT 'DAWSON',
    ADD COLUMN "waterMode" TEXT NOT NULL DEFAULT 'TIERED',
    ADD COLUMN "waterPerHeadCentavos" INTEGER,
    ADD COLUMN "electricProvider" TEXT NOT NULL DEFAULT 'VECO',
    ADD COLUMN "electricSubmeterEnabled" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "electricUnitLabel" TEXT NOT NULL DEFAULT 'kWh',
    ADD COLUMN "electricLastRate" DECIMAL(12,4);

ALTER TABLE "RoomBilling" ADD COLUMN "electricMeterId" TEXT;

CREATE TABLE "ElectricReading" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "meterId" TEXT NOT NULL,
    "readingDate" DATE NOT NULL,
    "value" DECIMAL(12,3) NOT NULL,
    "isMeterReset" BOOLEAN NOT NULL DEFAULT false,
    "previousReadingId" TEXT,
    "usage" DECIMAL(12,3),
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "voidReason" TEXT,
    "notes" TEXT,
    "enteredBy" TEXT NOT NULL,
    "enteredByRole" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ElectricReading_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ElectricReading_value_nonnegative" CHECK ("value" >= 0)
);
CREATE INDEX "ElectricReading_unitId_readingDate_idx" ON "ElectricReading"("unitId", "readingDate");
CREATE INDEX "ElectricReading_propertyId_idx" ON "ElectricReading"("propertyId");
ALTER TABLE "ElectricReading" ADD CONSTRAINT "ElectricReading_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ElectricCharge" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "tenantId" TEXT,
    "readingId" TEXT NOT NULL,
    "usage" DECIMAL(12,3) NOT NULL,
    "rate" DECIMAL(12,4),
    "amountCentavos" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "decidedBy" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "chargeId" TEXT,
    "billId" TEXT,
    "emailedAt" TIMESTAMP(3),
    "ledgerMonth" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ElectricCharge_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ElectricCharge_readingId_key" ON "ElectricCharge"("readingId");
CREATE UNIQUE INDEX "ElectricCharge_chargeId_key" ON "ElectricCharge"("chargeId");
CREATE INDEX "ElectricCharge_propertyId_status_idx" ON "ElectricCharge"("propertyId", "status");
CREATE INDEX "ElectricCharge_tenantId_status_idx" ON "ElectricCharge"("tenantId", "status");
ALTER TABLE "ElectricCharge" ADD CONSTRAINT "ElectricCharge_readingId_fkey" FOREIGN KEY ("readingId") REFERENCES "ElectricReading"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- One month's main electricity bill: rate = amount ÷ kWh.
CREATE TABLE "ElectricBill" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "billingMonth" TEXT NOT NULL,
    "readingDate" DATE NOT NULL,
    "billAmountCentavos" INTEGER NOT NULL,
    "billKwh" DECIMAL(12,3) NOT NULL,
    "rate" DECIMAL(12,4) NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ElectricBill_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ElectricBill_amounts_positive" CHECK ("billAmountCentavos" > 0 AND "billKwh" > 0)
);
CREATE INDEX "ElectricBill_propertyId_billingMonth_idx" ON "ElectricBill"("propertyId", "billingMonth");
ALTER TABLE "ElectricCharge" ADD CONSTRAINT "ElectricCharge_billId_fkey" FOREIGN KEY ("billId") REFERENCES "ElectricBill"("id") ON DELETE SET NULL ON UPDATE CASCADE;
