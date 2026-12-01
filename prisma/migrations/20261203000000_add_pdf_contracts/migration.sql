-- Contracts can now be an uploaded PDF instead of typed text.
-- Additive only: existing contracts keep kind = 'text' and work as before.
ALTER TABLE "Contract" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'text';
ALTER TABLE "Contract" ADD COLUMN "sourceFileId" TEXT;
ALTER TABLE "Contract" ADD COLUMN "sourceSha256" TEXT;
ALTER TABLE "Contract" ADD COLUMN "pageCount" INTEGER;
ALTER TABLE "Contract" ADD COLUMN "signEveryPage" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Contract" ADD COLUMN "tenantPagesSigned" INTEGER;
