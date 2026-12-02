// Database-backed tests: Basic/Pro plans and the 50-tenant limit.
//
//   TEST_DATABASE_URL=postgresql://... npm run test:integration

import { before, after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { BASIC, PRO, planForTenants } from "@/lib/pricing";

test("plan by tenant count", () => {
  assert.equal(planForTenants(1).name, BASIC.name);
  assert.equal(planForTenants(50).name, BASIC.name);
  assert.equal(planForTenants(51).name, PRO.name);
  assert.equal(planForTenants(500).name, PRO.name, "Pro has no upper limit");
});

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test("plan tests skipped (set TEST_DATABASE_URL)", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = url;
  delete process.env.RESEND_API_KEY;
  delete process.env.SEMAPHORE_API_KEY;
  run();
}

function run() {
  let prisma: typeof import("@/lib/prisma").prisma;
  let plans: typeof import("@/lib/plans");
  const tag = `p${Date.now().toString(36)}`;
  let accountId: string, unitId: string;

  before(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    plans = await import("@/lib/plans");
    const basic = await plans.getPlanByName(BASIC.name);
    accountId = (await prisma.account.create({ data: { name: `Plan ${tag}`, ownerName: "O", email: `plan.${tag}@example.test`, password: "x", planId: basic.id } })).id;
    const propertyId = (await prisma.property.create({ data: { accountId, name: "P", address: "Cebu", type: "apartment" } })).id;
    unitId = (await prisma.unit.create({ data: { propertyId, unitNumber: "1", rentAmount: 1000, status: "occupied" } })).id;
  });
  after(async () => {
    await prisma?.$disconnect();
  });

  describe("Basic and Pro", () => {
    test("seeded plans have the new prices and limits", async () => {
      const basic = await plans.getPlanByName(BASIC.name);
      const pro = await plans.getPlanByName(PRO.name);
      assert.equal(basic.price, 1500);
      assert.equal(basic.maxTenants, 50);
      assert.equal(pro.price, 3500);
      assert.equal(pro.maxTenants, -1);
    });

    test("Basic blocks the 51st tenant; deleted and moved-out tenants don't count", async () => {
      const base = String(Date.now()).slice(-6);
      await prisma.tenant.createMany({
        data: Array.from({ length: 50 }, (_, i) => ({ unitId, name: `T${i}`, phone: `0918${base}${String(i).padStart(2, "0")}`, moveInDate: new Date(), portalPin: "x" })),
      });
      assert.match((await plans.tenantLimitMessage(accountId)) ?? "", /Pro/);
      assert.equal((await plans.planForAccount(accountId)).name, BASIC.name, "50 is still Basic");

      const one = await prisma.tenant.findFirstOrThrow({ where: { unitId } });
      await prisma.tenant.update({ where: { id: one.id }, data: { deletedAt: new Date() } });
      assert.equal(await plans.tenantLimitMessage(accountId), null, "a deleted tenant frees a spot");
      await prisma.tenant.update({ where: { id: one.id }, data: { deletedAt: null, isActive: false } });
      assert.equal(await plans.tenantLimitMessage(accountId), null, "a moved-out tenant frees a spot");
    });

    test("Pro has no limit; renewals pick Pro above 50 tenants", async () => {
      await prisma.tenant.create({ data: { unitId, name: "Extra", phone: `0919${String(Date.now()).slice(-7)}`, moveInDate: new Date(), portalPin: "x" } });
      await prisma.tenant.create({ data: { unitId, name: "Extra 2", phone: `0919${String(Date.now() + 1).slice(-7)}`, moveInDate: new Date(), portalPin: "x" } });
      assert.equal((await plans.planForAccount(accountId)).name, PRO.name);
      const pro = await plans.getPlanByName(PRO.name);
      await prisma.account.update({ where: { id: accountId }, data: { planId: pro.id } });
      assert.equal(await plans.tenantLimitMessage(accountId), null);
    });

    test("older plans keep working as before (no new cap)", async () => {
      const legacy = await prisma.plan.create({ data: { name: `Free ${tag}`, price: 0, maxUnits: 3, maxTenants: 20, maxProperties: 1, features: {} } });
      await prisma.account.update({ where: { id: accountId }, data: { planId: legacy.id } });
      assert.equal(await plans.tenantLimitMessage(accountId), null);
    });
  });
}
