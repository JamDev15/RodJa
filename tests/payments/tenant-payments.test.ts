// Database-backed tests: payments tenants submit from the portal.
//
//   TEST_DATABASE_URL=postgresql://... npm run test:integration

import { before, after, describe, test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test("tenant payment tests skipped (set TEST_DATABASE_URL)", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = url;
  run();
}

function run() {
  let prisma: typeof import("@/lib/prisma").prisma;
  let tp: typeof import("@/lib/tenant-payments");
  let month: string;
  const tag = `tp${Date.now().toString(36)}`;
  let tenantId: string;

  before(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    tp = await import("@/lib/tenant-payments");
    month = (await import("@/lib/utils")).getCurrentMonth();
    const plan = await prisma.plan.create({ data: { name: `TP ${tag}`, price: 1500, maxUnits: -1, maxTenants: -1, maxProperties: -1, features: [] } });
    const accountId = (await prisma.account.create({ data: { name: `TP ${tag}`, ownerName: "O", email: `tp.${tag}@example.test`, password: "x", planId: plan.id } })).id;
    const propertyId = (await prisma.property.create({ data: { accountId, name: "P", address: "Cebu", type: "apartment" } })).id;
    const unitId = (await prisma.unit.create({ data: { propertyId, unitNumber: "1", rentAmount: 8000, status: "occupied" } })).id;
    tenantId = (await prisma.tenant.create({ data: { unitId, name: "Jam", phone: `0917${String(Date.now()).slice(-7)}`, moveInDate: new Date(), portalPin: "x", dueDay: 5 } })).id;
  });
  after(async () => {
    await prisma?.$disconnect();
  });

  describe("tenant payments", () => {
    test("an unpaid placeholder for the month is filled in", async () => {
      const ph = await prisma.payment.create({ data: { tenantId, amount: 8000, month, dueDate: new Date(), status: "pending" } });
      const p = await tp.recordTenantPayment(tenantId, { method: "gcash", proofUrl: "proof-1" });
      assert.equal(p?.id, ph.id);
      assert.equal(p?.status, "submitted");
    });

    test("a second payment is added, never replacing the first", async () => {
      const second = await tp.recordTenantPayment(tenantId, { method: "maya", proofUrl: "proof-2" });
      const all = await prisma.payment.findMany({ where: { tenantId }, orderBy: { createdAt: "asc" } });
      assert.equal(all.length, 2);
      assert.equal(all[0].proofUrl, "proof-1", "first proof kept");
      assert.equal(second?.amount, 8000);
    });

    test("an approved payment stays approved when the tenant pays again", async () => {
      const first = await prisma.payment.findFirstOrThrow({ where: { tenantId, proofUrl: "proof-1" } });
      await prisma.payment.update({ where: { id: first.id }, data: { status: "approved" } });
      await tp.recordTenantPayment(tenantId, { method: "bank", proofUrl: "proof-3" });
      assert.equal((await prisma.payment.findUniqueOrThrow({ where: { id: first.id } })).status, "approved");
      assert.equal((await tp.recentTenantPayments(tenantId)).length, 3);
    });
  });
}
