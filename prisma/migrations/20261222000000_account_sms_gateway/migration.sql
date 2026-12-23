-- Per-landlord Semaphore account (new table only; no existing table changes).
CREATE TABLE "SmsGateway" (
    "accountId" TEXT NOT NULL,
    "apiKeyCipher" TEXT NOT NULL,
    "apiKeyLast4" TEXT NOT NULL,
    "senderName" TEXT,
    "lastTestAt" TIMESTAMP(3),
    "lastTestOk" BOOLEAN,
    "lastTestNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SmsGateway_pkey" PRIMARY KEY ("accountId")
);

ALTER TABLE "SmsGateway" ADD CONSTRAINT "SmsGateway_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
