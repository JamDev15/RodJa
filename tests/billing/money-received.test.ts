// Database-backed tests: money counted by when it was received.
//
//   TEST_DATABASE_URL=postgresql://... npm run test:integration

import { before, after, describe, test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test("money received tests skipped (set TEST_DATABASE_URL)", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = url;
  run();
}

function run() {
  let prisma: typeof import("@/lib/prisma").prisma;
  let mr: typeof import("@/lib/money-received");
  const tag = `mr${Date.now().toString(36)}`;
  let accountId: string, t1: string, t2: string;
  const window = () => ({ from: new Date(Date.now() - 3600_000), to: new Date(Date.now() + 3600_000) });

  before(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    mr = await import("@/lib/money-received");
    const plan = await prisma.plan.create({ data: { name: `MR ${tag}`, price: 1500, maxUnits: -1, maxTenants: -1, maxProperties: -1, features: [] } });
    accountId = (await prisma.account.create({ data: { name: `MR ${tag}`, ownerName: "O", email: `mr.${tag}@example.test`, password: "x", planId: plan.id } })).id;
    const propertyId = (await prisma.property.create({ data: { accountId, name: "P", address: "Cebu", type: "apartment" } })).id;
    const u1 = (await prisma.unit.create({ data: { propertyId, unitNumber: "1", rentAmount: 3000, status: "occupied" } })).id;
    const u2 = (await prisma.unit.create({ data: { propertyId, unitNumber: "2", rentAmount: 5000, status: "occupied" } })).id;
    t1 = (await prisma.tenant.create({ data: { unitId: u1, name: "A", phone: `0917${String(Date.now()).slice(-7)}`, moveInDate: new Date("2026-08-23"), portalPin: "x" } })).id;
    t2 = (await prisma.tenant.create({ data: { unitId: u2, name: "B", phone: `0918${String(Date.now()).slice(-7)}`, moveInDate: new Date("2026-08-01"), portalPin: "x" } })).id;
  });
  after(async () => {
    await prisma?.$disconnect();
  });

  describe("money received", () => {
    test("an older month's bill marked paid today counts today, by bill type", async () => {
      const l = await prisma.monthlyLedger.create({ data: { tenantId: t1, month: "2026-10", rentAmount: 3000, electricAmount: 450 } });
      await prisma.monthlyLedger.update({ where: { id: l.id }, data: { rentPaid: true, electricPaid: true } });
      const { from, to } = window();
      const r = await mr.moneyReceived(accountId, from, to);
      assert.equal(r.length, 1);
      assert.deepEqual([r[0].rent, r[0].electric, r[0].total, r[0].method], [3000, 450, 3450, "Marked paid"]);
    });

    test("a part payment counts only what was paid, and un-marking takes it back", async () => {
      const l = await prisma.monthlyLedger.create({ data: { tenantId: t2, month: "2026-11", rentAmount: 5000 } });
      await prisma.monthlyLedger.update({ where: { id: l.id }, data: { rentPaidAmount: 2000 } });
      const { from, to } = window();
      let t2total = (await mr.moneyReceived(accountId, from, to)).filter((x) => x.tenantId === t2).reduce((s, x) => s + x.total, 0);
      assert.equal(t2total, 2000);
      await prisma.monthlyLedger.update({ where: { id: l.id }, data: { rentPaidAmount: null, rentPaid: false } });
      t2total = (await mr.moneyReceived(accountId, from, to)).filter((x) => x.tenantId === t2).reduce((s, x) => s + x.total, 0);
      assert.equal(t2total, 0);
    });

    test("an approved payment counts on its paid date; recorded twice, it counts once", async () => {
      await prisma.payment.create({ data: { tenantId: t1, amount: 3450, month: "2026-10", dueDate: new Date(), status: "approved", paidDate: new Date() } });
      const { from, to } = window();
      const t1total = (await mr.moneyReceived(accountId, from, to)).filter((x) => x.tenantId === t1).reduce((s, x) => s + x.total, 0);
      assert.equal(t1total, 3450);
    });

    test("nothing outside the window", async () => {
      const r = await mr.moneyReceived(accountId, new Date("2020-01-01"), new Date("2020-02-01"));
      assert.equal(r.length, 0);
    });
  });
}
