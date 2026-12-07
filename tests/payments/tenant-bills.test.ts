// Database-backed tests: the tenant portal shows the tracker bills the
// invoice showed, the tenant's payment covers them, and approving it marks
// them paid.
//
//   TEST_DATABASE_URL=postgresql://... npm run test:integration

import { before, after, describe, test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test("tenant bill tests skipped (set TEST_DATABASE_URL)", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = url;
  run();
}

function run() {
  let prisma: typeof import("@/lib/prisma").prisma;
  let tb: typeof import("@/lib/tenant-bills");
  let tp: typeof import("@/lib/tenant-payments");
  const tag = `tb${Date.now().toString(36)}`;
  let tenantId: string, noBills: string;
  const now = new Date("2027-03-05T01:00:00Z");
  const month = "2027-03";

  before(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    tb = await import("@/lib/tenant-bills");
    tp = await import("@/lib/tenant-payments");
    const plan = await prisma.plan.create({ data: { name: `TB ${tag}`, price: 1500, maxUnits: -1, maxTenants: -1, maxProperties: -1, features: [] } });
    const accountId = (await prisma.account.create({ data: { name: `TB ${tag}`, ownerName: "O", email: `tb.${tag}@example.test`, password: "x", planId: plan.id } })).id;
    const prop = (await prisma.property.create({ data: { accountId, name: "RYC", address: "Cebu", type: "apartment" } })).id;
    const u1 = (await prisma.unit.create({ data: { propertyId: prop, unitNumber: "13", rentAmount: 7000, status: "occupied" } })).id;
    const u2 = (await prisma.unit.create({ data: { propertyId: prop, unitNumber: "1", rentAmount: 5000, status: "occupied" } })).id;
    tenantId = (await prisma.tenant.create({ data: { unitId: u1, name: "Mel", phone: `0917${String(Date.now()).slice(-7)}`, moveInDate: new Date("2026-11-01T16:00:00Z"), portalPin: "x", dueDay: 5 } })).id;
    noBills = (await prisma.tenant.create({ data: { unitId: u2, name: "Jo", phone: `0918${String(Date.now()).slice(-7)}`, moveInDate: new Date("2026-11-01"), portalPin: "x" } })).id;
    await prisma.monthlyLedger.create({ data: { tenantId, month, rentAmount: 7000, electricAmount: 100, waterAmount: 100, balance: 50 } });
  });
  after(async () => {
    await prisma?.$disconnect();
  });

  describe("tenant portal bills", () => {
    test("the portal shows the invoice's lines and total", async () => {
      const bills = await tb.unpaidBills(tenantId, now);
      assert.equal(bills.length, 1);
      assert.deepEqual(bills[0].items.map((i) => [i.label, i.amount]), [["Rent", 7000], ["Electricity", 100], ["Water", 100], ["Previous unpaid balance", 50]]);
      assert.equal(bills[0].total, 7250);
    });

    test("the tenant's payment is for the bills, and approving it marks them paid", async () => {
      const p = await tp.recordTenantPayment(tenantId, { method: "gcash", proofUrl: "proof" }, now);
      assert.equal(p?.amount, 7250);
      assert.deepEqual([p?.rentAmount, p?.electricAmount, p?.waterAmount], [7000, 100, 100]);
      assert.equal(Array.isArray(p?.ledgerIds) && p.ledgerIds.length, 1);
      assert.equal(await tb.settleLedgers(tenantId, p?.ledgerIds), 1);
      assert.deepEqual(await tb.unpaidBills(tenantId, now), [], "nothing left to pay");
      const l = await prisma.monthlyLedger.findFirstOrThrow({ where: { tenantId, month } });
      assert.deepEqual([l.rentPaid, l.electricPaid, l.waterPaid, l.balancePaid], [true, true, true, true]);
      assert.equal(await tb.settleLedgers(tenantId, p?.ledgerIds), 0, "approving twice changes nothing");
    });

    test("paid-deposit tenants see rent only within three Manila calendar days of the due date", async () => {
      await prisma.tenant.update({ where: { id: noBills }, data: { depositPaid: true, dueDay: 15 } });
      const before = new Date("2027-07-11T15:59:59Z");
      const opens = new Date("2027-07-11T16:00:00Z");
      const early = await tb.tenantPortalBilling(noBills, before);
      assert.equal(early?.rentAmount, 0);
      assert.equal(early?.rentAmountToSubmit, 0);
      await assert.rejects(tp.recordTenantPayment(noBills, { method: "gcash", proofUrl: "early" }, before), /no bills available/i);
      assert.equal((await tb.tenantPortalBilling(noBills, opens))?.rentAmount, 5000);

      const row = await prisma.monthlyLedger.create({ data: { tenantId: noBills, month: "2027-07", rentAmount: 5000, waterAmount: 100 } });
      assert.equal((await tb.tenantPortalBilling(noBills, before))?.bills.length, 0);
      const visible = await tb.tenantPortalBilling(noBills, opens);
      assert.deepEqual(visible?.bills.map((bill) => [bill.ledgerId, bill.total]), [[row.id, 5100]]);
      assert.equal((await prisma.tenant.findUniqueOrThrow({ where: { id: noBills } })).depositPaid, true);
      await prisma.monthlyLedger.delete({ where: { id: row.id } });
      await prisma.tenant.update({ where: { id: noBills }, data: { dueDay: 5 } });
    });

    test("without tracker bills, a payment is still the rent", async () => {
      const p = await tp.recordTenantPayment(noBills, { method: "gcash", proofUrl: "proof" }, now);
      assert.equal(p?.amount, 5000);
      assert.equal(p?.ledgerIds, null);
    });
  });

  describe("invoice numbers", () => {
    test("next number goes after the highest one, even when earlier documents were deleted", async () => {
      const inv = await import("@/lib/invoices");
      const t = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, include: { unit: { include: { property: true } } } });
      const accountId = t.unit.property.accountId;
      const mk = (number: string) => prisma.invoice.create({ data: { accountId, tenantId, type: "invoice", number, items: [], total: 1, token: `${tag}${number}` } });
      // INV-00001 and INV-00003 exist, INV-00002 was deleted: a count would give INV-00003 again.
      await mk("INV-00001");
      await mk("INV-00003");
      assert.equal(await inv.nextNumber(accountId, "invoice"), "INV-00004");
      assert.equal(await inv.nextNumber(accountId, "invoice", 2), "INV-00006");
      assert.equal(await inv.nextNumber(accountId, "receipt"), "RCPT-00001");
    });
  });
}
