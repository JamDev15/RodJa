-- Per-account on/off switches for optional dashboard features. Additive only.
CREATE TABLE "AccountFeature" (
    "accountId" TEXT NOT NULL,
    "feature" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccountFeature_pkey" PRIMARY KEY ("accountId","feature")
);

ALTER TABLE "AccountFeature" ADD CONSTRAINT "AccountFeature_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
