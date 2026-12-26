// Database-backed tests: platform admin granting paid access by hand.
//
//   TEST_DATABASE_URL=postgresql://... npm run test:integration

import { before, after, describe, test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test("grant access tests skipped (set TEST_DATABASE_URL)", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = url;
  delete process.env.RESEND_API_KEY;
  delete process.env.SEMAPHORE_API_KEY;
  process.env.AUTH_SECRET ??= "test-secret";
  run();
}

const DAY = 86400000;

function run() {
  let prisma: typeof import("@/lib/prisma").prisma;
  let ga: typeof import("@/lib/admin-access");
  let billing: typeof import("@/lib/billing");
  const tag = `g${Date.now().toString(36)}`;
  let paidPlanId: string, freePlanId: string;
  let n = 0;
  const account = async (planId: string, data: Record<string, unknown> = {}) =>
    (await prisma.account.create({ data: { name: `G ${tag} ${n}`, ownerName: "O", email: `g${n++}.${tag}@example.test`, password: "x", planId, ...data } })).id;

  before(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    ga = await import("@/lib/admin-access");
    billing = await import("@/lib/billing");
    paidPlanId = (await prisma.plan.create({ data: { name: `Paid ${tag}`, price: 499, maxUnits: -1, maxTenants: -1, maxProperties: -1, features: [] } })).id;
    freePlanId = (await prisma.plan.create({ data: { name: `Free ${tag}`, price: 0, maxUnits: 3, maxTenants: 20, maxProperties: 1, features: [] } })).id;
  });
  after(async () => {
    await prisma?.$disconnect();
  });

  describe("statement billing menu", () => {
    test("ordinary accounts hide statements; advanced accounts show them, with utilities unaffected", async () => {
      const { statementBillingVisibility, STATEMENT_BILLING_FEATURE } = await import("@/lib/statement-billing-visibility");
      const { disabledFeatures, isOptionalFeature } = await import("@/lib/features");
      const ordinary = await account(paidPlanId);
      const advanced = await account(paidPlanId, { advancedBilling: true });
      assert.deepEqual(await statementBillingVisibility(ordinary), { visible: false, activeBilling: false });
      assert.deepEqual(await statementBillingVisibility(advanced), { visible: true, activeBilling: false });
      const off = await disabledFeatures(ordinary);
      assert.ok(off.has(STATEMENT_BILLING_FEATURE));
      assert.ok(!off.has("collections"), "normal water/electricity tools remain available");
      assert.equal(isOptionalFeature(STATEMENT_BILLING_FEATURE), false, "owners cannot change admin visibility");
      await prisma.accountFeature.create({ data: { accountId: ordinary, feature: STATEMENT_BILLING_FEATURE, enabled: true } });
      assert.equal((await statementBillingVisibility(ordinary)).visible, true);
      await prisma.accountFeature.create({ data: { accountId: advanced, feature: STATEMENT_BILLING_FEATURE, enabled: false } });
      assert.equal((await statementBillingVisibility(advanced)).visible, false);
      assert.equal((await prisma.account.findUniqueOrThrow({ where: { id: advanced } })).advancedBilling, true, "visibility does not alter advanced billing rules");
    });

    test("active statement billing cannot be hidden by an override", async () => {
      const { statementBillingVisibility, STATEMENT_BILLING_FEATURE } = await import("@/lib/statement-billing-visibility");
      const id = await account(paidPlanId);
      const property = await prisma.property.create({ data: { accountId: id, name: "Test active property", address: "Test", type: "apartment" } });
      await prisma.billingProfile.create({ data: { accountId: id, propertyId: property.id, enabled: true, cycles: [{ key: "A", day: 15 }, { key: "B", day: 30 }] } });
      await prisma.accountFeature.create({ data: { accountId: id, feature: STATEMENT_BILLING_FEATURE, enabled: false } });
      assert.deepEqual(await statementBillingVisibility(id), { visible: true, activeBilling: true });
      assert.equal((await prisma.billingProfile.findUniqueOrThrow({ where: { propertyId: property.id } })).enabled, true);
    });
  });

  describe("grant access", () => {
    test("a suspended account with an overdue bill is reopened for one month", async () => {
      const now = new Date("2026-12-02T04:00:00Z");
      const id = await account(paidPlanId, { isActive: false });
      const overdue = await prisma.billingRecord.create({ data: { accountId: id, amount: 499, period: "October 2026", dueDate: new Date("2026-10-15T00:00:00Z"), status: "overdue" } });
      const r = await ga.grantAccess(id, { months: 1, amount: 500, note: "GCash deposit" }, now);
      assert.ok(r.ok);
      assert.equal(r.ok && r.paidUntil.toISOString(), "2027-01-02T04:00:00.000Z");
      const bill = await prisma.billingRecord.findUniqueOrThrow({ where: { id: overdue.id } });
      assert.equal(bill.status, "paid", "the open bill is settled, not left beside it");
      assert.equal(bill.amount, 500);
      assert.match(bill.referenceNumber ?? "", /GCash deposit/);
      assert.equal((await prisma.account.findUniqueOrThrow({ where: { id } })).isActive, true);

      // The daily billing job keeps it open until the paid-until date…
      await billing.runBillingSweep(new Date("2026-12-20T00:00:00Z"));
      assert.equal((await prisma.account.findUniqueOrThrow({ where: { id } })).isActive, true);
      // …with next month's bill already waiting, due on the paid-until date…
      const next = await prisma.billingRecord.findFirstOrThrow({ where: { accountId: id }, orderBy: { dueDate: "desc" } });
      assert.equal(next.status, "pending");
      assert.equal(next.dueDate.toISOString(), "2027-01-02T04:00:00.000Z");
      // …and pauses only if that bill is still unpaid once the month runs out.
      await billing.runBillingSweep(new Date("2027-01-02T05:00:00Z"));
      assert.equal((await prisma.account.findUniqueOrThrow({ where: { id } })).isActive, false);
    });

    test("more months extend from the current paid-until date", async () => {
      const id = await account(paidPlanId);
      await prisma.billingRecord.create({ data: { accountId: id, amount: 499, period: "December 2026", dueDate: new Date("2026-12-10T00:00:00Z"), status: "paid", paidAt: new Date() } });
      const r = await ga.grantAccess(id, { months: 3, amount: 1500 }, new Date("2026-12-02T00:00:00Z"));
      assert.equal(r.ok && r.paidUntil.toISOString(), "2027-04-10T00:00:00.000Z");
      assert.equal(await prisma.billingRecord.count({ where: { accountId: id, status: "paid" } }), 4);
      assert.equal((await ga.paidThrough(id))?.toISOString(), "2027-04-10T00:00:00.000Z");
    });

    test("a free-plan account moves to a paid plan and the free-trial job leaves it alone", async () => {
      const now = new Date("2026-12-02T00:00:00Z");
      const id = await account(freePlanId, { isActive: false, trialEndsAt: new Date("2026-09-08T00:00:00Z") });
      const r = await ga.grantAccess(id, { months: 1, amount: 500 }, now);
      assert.ok(r.ok);
      const acct = await prisma.account.findUniqueOrThrow({ where: { id }, include: { plan: true } });
      assert.ok(acct.plan.price > 0, `now on ${acct.plan.name}`);
      assert.equal(acct.trialEndsAt, null);
      await billing.runFreeTrialSweep(new Date("2026-12-03T00:00:00Z"));
      await billing.runBillingSweep(new Date("2026-12-03T00:00:00Z"));
      assert.equal((await prisma.account.findUniqueOrThrow({ where: { id } })).isActive, true);
    });

    test("an account still on its trial: 1 month from today, settling the trial bill", async () => {
      const now = new Date("2026-12-02T04:59:00Z");
      const id = await account(paidPlanId, { trialEndsAt: new Date(now.getTime() + DAY) });
      await prisma.billingRecord.create({ data: { accountId: id, amount: 499, period: "December 2026", dueDate: new Date(now.getTime() + DAY), status: "pending" } });
      const r = await ga.grantAccess(id, { months: 1, amount: 500 }, now);
      assert.equal(r.ok && r.paidUntil.toISOString(), "2027-01-02T04:59:00.000Z", "expires the same day next month");
      assert.equal(await prisma.billingRecord.count({ where: { accountId: id } }), 1, "the trial bill is the one marked paid");
      await billing.runBillingSweep(new Date("2026-12-04T00:00:00Z"));
      assert.equal((await prisma.account.findUniqueOrThrow({ where: { id } })).isActive, true, "not paused when the trial ends");
    });

    test("bad input and lifetime accounts are refused", async () => {
      const id = await account(paidPlanId);
      assert.equal((await ga.grantAccess(id, { months: 0, amount: 500 })).ok, false);
      assert.equal((await ga.grantAccess(id, { months: 1, amount: -1 })).ok, false);
      const life = await account(paidPlanId, { lifetimeAccess: true });
      assert.deepEqual(await ga.grantAccess(life, { months: 1, amount: 500 }), { ok: false, error: "This account already has lifetime access" });
      assert.deepEqual(await ga.grantAccess("nope", { months: 1, amount: 500 }), { ok: false, error: "Account not found" });
    });
  });
}

