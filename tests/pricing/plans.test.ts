// Database-backed tests: standard plans, tenant limits and changing plans.
//
//   TEST_DATABASE_URL=postgresql://... npm run test:integration

import { before, after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { PLANS, planForTenants } from "@/lib/pricing";

test("plan by tenant count", () => {
  const at = (n: number) => planForTenants(n).price;
  assert.deepEqual([0, 1, 20, 21, 50, 51, 100, 101, 5000].map(at), [499, 499, 499, 999, 999, 1500, 1500, 3500, 3500]);
});

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test("plan tests skipped (set TEST_DATABASE_URL)", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = url;
  process.env.AUTH_SECRET ??= "test-only"; // signs the renew links the billing job builds
  delete process.env.RESEND_API_KEY;
  delete process.env.SEMAPHORE_API_KEY;
  run();
}

function run() {
  let prisma: typeof import("@/lib/prisma").prisma;
  let plans: typeof import("@/lib/plans");
  let change: typeof import("@/lib/change-plan").changePlan;
  let billing: typeof import("@/lib/billing");
  const tag = `p${Date.now().toString(36)}`;
  let n = 0;
  const NOW = new Date("2026-12-25T00:00:00Z");
  const id = (name: string) => PLANS.find((p) => p.name === name)!.id;

  const account = async (planId: string, extra: object = {}) =>
    (await prisma.account.create({ data: { name: `Plan ${tag} ${++n}`, ownerName: "O", email: `${tag}.${n}@example.test`, password: "x", planId, ...extra } })).id;
  const old = async (name: string, price: number, maxTenants: number) =>
    (await prisma.plan.create({ data: { name, price, maxTenants, maxUnits: -1, maxProperties: -1, features: {} } })).id;
  const bill = (accountId: string, status: string, due: string, amount: number) =>
    prisma.billingRecord.create({ data: { accountId, status, dueDate: new Date(due), amount, period: "P" } });
  const addTenants = async (accountId: string, count: number) => {
    const p = await prisma.property.create({ data: { accountId, name: "P", address: "Cebu", type: "apartment" } });
    const u = await prisma.unit.create({ data: { propertyId: p.id, unitNumber: "1", rentAmount: 1000 } });
    const k = ++n;
    await prisma.tenant.createMany({ data: Array.from({ length: count }, (_, i) => ({ unitId: u.id, name: `T${i}`, phone: `09${tag}${k}x${i}`, moveInDate: NOW, portalPin: "x" })) });
    return u.id;
  };
  const get = (accountId: string) => prisma.account.findUniqueOrThrow({ where: { id: accountId }, include: { plan: true, billingRecords: { orderBy: { dueDate: "asc" } } } });

  before(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    plans = await import("@/lib/plans");
    change = (await import("@/lib/change-plan")).changePlan;
    billing = await import("@/lib/billing");
  });
  after(async () => {
    // Leave nothing billable behind for the other suites' sweeps.
    await prisma.account.updateMany({ where: { email: { startsWith: `${tag}.` } }, data: { isActive: false } });
    await prisma.$disconnect();
  });

  describe("standard plans", () => {
    test("rows are created once with the right prices, even when asked at the same time", async () => {
      await Promise.all([1, 2, 3].map(() => plans.ensureStandardPlans()));
      const rows = await prisma.plan.findMany({ where: { id: { in: PLANS.map((p) => p.id) } }, orderBy: { price: "asc" } });
      assert.deepEqual(rows.map((r) => [r.name, r.price, r.maxTenants]), [["Starter", 499, 20], ["Growth", 999, 50], ["Plus", 1500, 100], ["Business", 3500, -1]]);
      assert.equal((await plans.getSubscriptionPlan()).price, 499);
    });

    test("Starter blocks the 21st tenant; deleted and moved-out tenants don't count", async () => {
      const a = await account(id("Starter"));
      const unitId = await addTenants(a, 20);
      assert.match((await plans.tenantLimitMessage(a)) ?? "", /Growth \(₱999/);
      assert.equal((await plans.planForAccount(a)).name, "Starter", "20 still fits");
      const one = await prisma.tenant.findFirstOrThrow({ where: { unitId } });
      await prisma.tenant.update({ where: { id: one.id }, data: { deletedAt: new Date() } });
      assert.equal(await plans.tenantLimitMessage(a), null);
      await prisma.tenant.update({ where: { id: one.id }, data: { deletedAt: null, isActive: false } });
      assert.equal(await plans.tenantLimitMessage(a), null);
    });

    test("earlier plans keep their price and their own limits", async () => {
      const unlimited = await account(await old("Pro (₱499, earlier plan)", 499, 20)); // even with a stray limit on the row
      await addTenants(unlimited, 25);
      assert.equal(await plans.tenantLimitMessage(unlimited), null);
      const basic = await account(await old("Basic", 1500, 50));
      await bill(basic, "paid", "2026-12-05", 1500);
      await addTenants(basic, 50);
      assert.match((await plans.tenantLimitMessage(basic)) ?? "", /Plus \(₱1,500/);
      await billing.runBillingSweep(new Date("2026-12-05T01:00:00Z"));
      assert.equal((await get(basic)).billingRecords[1].amount, 1500);
      const free = await account(await old(`Free ${tag}`, 0, 20));
      await addTenants(free, 21);
      assert.equal(await plans.tenantLimitMessage(free), null);
    });
  });

  describe("changing plans", () => {
    test("cheaper: switches now, the open bill gets the new price and keeps its due date", async () => {
      const a = await account(await old("Basic", 1500, 50));
      await bill(a, "paid", "2026-12-10", 1500);
      await bill(a, "pending", "2027-01-10", 1500);
      assert.deepEqual(await change(a, id("Starter"), NOW), { ok: true, applied: true });
      const r = await get(a);
      assert.equal(r.plan.name, "Starter");
      assert.deepEqual([r.billingRecords[1].amount, r.billingRecords[1].dueDate.toISOString().slice(0, 10)], [499, "2027-01-10"]);
      await billing.runBillingSweep(new Date("2026-12-26T00:00:00Z"));
      assert.equal((await get(a)).isActive, true);
    });

    test("dearer: starts once paid, and the next billing run doesn't pause them", async () => {
      const a = await account(id("Starter"));
      await bill(a, "paid", "2026-11-26", 499);
      await bill(a, "pending", "2026-12-26", 499); // due tomorrow
      assert.deepEqual(await change(a, id("Growth"), NOW), { ok: true, applied: false });
      let r = await get(a);
      assert.equal(r.plan.name, "Starter");
      assert.equal(r.billingRecords[1].amount, 999);
      assert.equal(r.billingRecords[1].targetPlanId, id("Growth"));
      await billing.runBillingSweep(new Date("2026-12-26T00:00:00Z"));
      r = await get(a);
      assert.equal(r.isActive, true);
    });

    test("in the free trial: switches now and the trial isn't cut short", async () => {
      const a = await account(id("Starter"), { trialEndsAt: new Date("2026-12-28") });
      await bill(a, "pending", "2026-12-28", 499);
      assert.deepEqual(await change(a, id("Plus"), NOW), { ok: true, applied: true });
      const r = await get(a);
      assert.deepEqual([r.plan.name, r.billingRecords.length, r.billingRecords[0].amount, r.billingRecords[0].dueDate.toISOString().slice(0, 10)], ["Plus", 1, 1500, "2026-12-28"]);
    });

    test("refused: too small, unknown plan, or a payment waiting for review", async () => {
      const a = await account(id("Growth"));
      await addTenants(a, 21);
      assert.equal((await change(a, id("Starter"), NOW)).ok, false);
      assert.equal((await change(a, await old("Pro", 3500, -1), NOW)).ok, false, "earlier plans can't be picked");
      await bill(a, "submitted", "2027-01-10", 999);
      assert.equal((await change(a, id("Plus"), NOW)).ok, false);
    });

    test("a setup fee on the open bill survives a plan change", async () => {
      const { saveCustomPlan, endCustomPlan } = await import("@/lib/custom-plan");
      const a = await account(id("Growth"));
      await bill(a, "pending", "2027-01-10", 999);
      await saveCustomPlan(a, { price: 5000, setupFee: 8000, maxTenants: null, monthlyTexts: null, note: null, updateOpenBill: true }, NOW);
      await endCustomPlan(a);
      assert.equal((await get(a)).billingRecords[0].amount, 8999);
      await change(a, id("Starter"), NOW);
      assert.equal((await get(a)).billingRecords[0].amount, 8499);
    });
  });
}
