-- Per-landlord SMS sender names (new table only; no existing table changes).
CREATE TABLE "SmsSenderName" (
    "accountId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SmsSenderName_pkey" PRIMARY KEY ("accountId")
);

ALTER TABLE "SmsSenderName" ADD CONSTRAINT "SmsSenderName_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
