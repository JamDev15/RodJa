// Database-backed tests: one landlord's own price, setup fee and limits.
//
//   TEST_DATABASE_URL=postgresql://... npm run test:integration

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { customDetails, setupFeeOn } from "@/lib/custom-plan-details";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test("custom plan tests skipped (set TEST_DATABASE_URL)", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = url;
  process.env.AUTH_SECRET ??= "test-only"; // signs the renew links the billing job builds
  delete process.env.RESEND_API_KEY;
  delete process.env.SEMAPHORE_API_KEY;
  run();
}

function run() {
  let prisma: typeof import("@/lib/prisma").prisma;
  let cp: typeof import("@/lib/custom-plan");
  let plans: typeof import("@/lib/plans");
  let billing: typeof import("@/lib/billing");
  const tag = `c${Date.now().toString(36)}`;
  let n = 0;
  const NOW = new Date("2026-12-25T00:00:00Z");
  const base = { price: 5000, setupFee: 0, maxTenants: null, monthlyTexts: null, note: null, updateOpenBill: true };

  const account = async (planId: string, extra: object = {}) =>
    (await prisma.account.create({ data: { name: `Cust ${tag} ${++n}`, ownerName: "O", email: `${tag}.${n}@example.test`, password: "x", planId, ...extra } })).id;
  const bill = (accountId: string, status: string, due: string, amount: number, extra: object = {}) =>
    prisma.billingRecord.create({ data: { accountId, status, dueDate: new Date(due), amount, period: "P", ...extra } });
  const bills = (accountId: string) => prisma.billingRecord.findMany({ where: { accountId }, orderBy: { dueDate: "asc" } });
  const planOf = async (id: string) => (await prisma.account.findUniqueOrThrow({ where: { id }, include: { plan: true } })).plan;
  const basic = () => plans.getPlanByName("Starter");
  const addTenants = async (accountId: string, count: number) => {
    const p = await prisma.property.create({ data: { accountId, name: "P", address: "Cebu", type: "apartment" } });
    const u = await prisma.unit.create({ data: { propertyId: p.id, unitNumber: "1", rentAmount: 1 } });
    await prisma.tenant.createMany({ data: Array.from({ length: count }, (_, i) => ({ unitId: u.id, name: `T${i}`, phone: `09${tag}${n}${i}`, moveInDate: NOW, portalPin: "x" })) });
  };

  before(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    cp = await import("@/lib/custom-plan");
    plans = await import("@/lib/plans");
    billing = await import("@/lib/billing");
  });
  after(async () => {
    // Leave nothing billable behind for the other suites' sweeps.
    await prisma.account.updateMany({ where: { email: { startsWith: `${tag}.` } }, data: { isActive: false } });
    await prisma.$disconnect();
  });

  describe("custom plan", () => {
    test("setup fee is on one bill only; the billing job then charges the custom price", async () => {
      const id = await account((await basic()).id);
      const other = await account((await basic()).id);
      await bill(id, "paid", "2026-12-05", 1500);
      await bill(other, "paid", "2026-12-05", 1500);
      assert.deepEqual(await cp.saveCustomPlan(id, { ...base, setupFee: 8000, note: "secret" }, NOW), { ok: true });

      const next = (await bills(id))[1];
      assert.equal(next.amount, 13000);
      assert.equal(next.dueDate.toISOString().slice(0, 10), "2027-01-05");
      assert.deepEqual(setupFeeOn(await planOf(id), next), { setupFee: 8000, monthly: 5000 });

      await prisma.billingRecord.update({ where: { id: next.id }, data: { status: "paid" } });
      await billing.runBillingSweep(new Date("2027-01-05T01:00:00Z"));
      assert.deepEqual((await bills(id)).map((b) => b.amount), [1500, 13000, 5000]);
      assert.deepEqual((await bills(other)).map((b) => b.amount), [1500, 499], "nobody else's bill changes");
      assert.equal((await planOf(id)).isActive, false, "never on sale");
    });

    test("saving twice doesn't charge the setup fee twice", async () => {
      const id = await account((await basic()).id);
      await bill(id, "pending", "2027-01-10", 1500, { targetPlanId: "old-upgrade" });
      await cp.saveCustomPlan(id, { ...base, setupFee: 8000 }, NOW);
      await cp.saveCustomPlan(id, { ...base, setupFee: 8000 }, NOW);
      const [b, ...rest] = await bills(id);
      assert.equal(b.amount, 13000);
      assert.equal(b.targetPlanId, null, "an old upgrade request can't undo the custom plan");
      assert.equal(rest.length, 0);
      await cp.saveCustomPlan(id, { ...base, price: 6500 }, NOW);
      assert.equal((await bills(id))[0].amount, 6500, "fee removed");
      assert.equal(await prisma.plan.count({ where: { features: { path: ["custom", "accountId"], equals: id } } }), 1);
    });

    test("the open bill can keep its old price", async () => {
      const id = await account((await basic()).id);
      await bill(id, "pending", "2027-01-10", 1500);
      await cp.saveCustomPlan(id, { ...base, setupFee: 2000, updateOpenBill: false }, NOW);
      await cp.saveCustomPlan(id, { ...base, setupFee: 2000, updateOpenBill: false }, NOW);
      assert.equal((await bills(id))[0].amount, 3500);
    });

    test("ending it goes back to the earlier plan, even an old 499 one", async () => {
      const old = await prisma.plan.create({ data: { name: `Old ${tag}`, price: 499, maxUnits: -1, maxTenants: -1, maxProperties: -1, features: {}, isActive: false } });
      const id = await account(old.id);
      await bill(id, "pending", "2027-01-10", 499);
      await cp.saveCustomPlan(id, base, NOW);
      await cp.saveCustomPlan(id, { ...base, price: 6000 }, NOW);
      assert.equal((await cp.endCustomPlan(id)).ok, true);
      assert.equal((await planOf(id)).id, old.id);
      assert.equal((await bills(id))[0].amount, 499);
      assert.equal((await cp.endCustomPlan(id)).ok, false);
    });

    test("ending it with too many tenants for the earlier plan moves them to one that fits", async () => {
      const id = await account((await basic()).id);
      await cp.saveCustomPlan(id, base, NOW);
      await addTenants(id, 51);
      await cp.endCustomPlan(id);
      assert.equal((await planOf(id)).name, "Plus");
    });

    test("tenant limit applies, and renewals keep the custom price", async () => {
      const id = await account((await basic()).id);
      await addTenants(id, 3);
      assert.equal((await cp.saveCustomPlan(id, { ...base, maxTenants: 2 }, NOW)).ok, false, "below what they have");
      await cp.saveCustomPlan(id, { ...base, maxTenants: 4 }, NOW);
      assert.equal(await plans.tenantLimitMessage(id), null);
      await cp.saveCustomPlan(id, { ...base, maxTenants: 3 }, NOW);
      assert.match((await plans.tenantLimitMessage(id)) ?? "", /custom plan includes up to 3/);
      assert.equal((await plans.planForAccount(id)).price, 5000);
    });

    test("a new bill is never due in under a week, so the account isn't paused by surprise", async () => {
      const id = await account((await basic()).id);
      await bill(id, "paid", "2026-06-01", 1500);
      await cp.saveCustomPlan(id, { ...base, setupFee: 1 }, NOW);
      assert.equal((await bills(id))[1].dueDate.toISOString().slice(0, 10), "2027-01-01");
    });

    test("refused for lifetime accounts and while a payment is waiting for review", async () => {
      const life = await account((await basic()).id, { lifetimeAccess: true });
      assert.equal((await cp.saveCustomPlan(life, base, NOW)).ok, false);
      const id = await account((await basic()).id);
      await bill(id, "submitted", "2027-01-10", 1500);
      assert.equal((await cp.saveCustomPlan(id, base, NOW)).ok, false);
      assert.equal((await bills(id))[0].amount, 1500);
    });

    test("a cloned account gets its own copy, without the private note", async () => {
      const id = await account((await basic()).id);
      await cp.saveCustomPlan(id, { ...base, note: "secret" }, NOW);
      const { cloneAccountFeatures } = await import("@/lib/admin-clone-account");
      const c = await cloneAccountFeatures(id, { name: "Copy", ownerName: "O", email: `${tag}.clone@example.test`, password: "password1", lifetimeAccess: false });
      const [a, b] = [await planOf(id), await planOf(c.account.id)];
      assert.notEqual(a.id, b.id);
      assert.equal(b.price, 5000);
      assert.equal(customDetails(b)?.note, null);
      assert.equal(customDetails(b)?.accountId, c.account.id);
    });
  });
}
