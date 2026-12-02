// Database-backed tests: automations sent only to chosen tenants.
//
//   TEST_DATABASE_URL=postgresql://... npm run test:integration

import { before, after, describe, test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test("automation tenant tests skipped (set TEST_DATABASE_URL)", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = url;
  delete process.env.RESEND_API_KEY;
  delete process.env.SEMAPHORE_API_KEY;
  run();
}

function run() {
  let prisma: typeof import("@/lib/prisma").prisma;
  let at: typeof import("@/lib/automation-tenants");
  let auto: typeof import("@/lib/automations");
  const tag = `at${Date.now().toString(36)}`;
  let accountId: string, otherTenant: string;
  const t: string[] = [];
  let n = 0;
  const phone = () => `0917${String(Date.now()).slice(-5)}${String(n++).padStart(2, "0")}`;

  before(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    at = await import("@/lib/automation-tenants");
    auto = await import("@/lib/automations");
    const plan = await prisma.plan.create({ data: { name: `AT ${tag}`, price: 1500, maxUnits: -1, maxTenants: -1, maxProperties: -1, features: [] } });
    accountId = (await prisma.account.create({ data: { name: `AT ${tag}`, ownerName: "O", email: `at.${tag}@example.test`, password: "x", planId: plan.id } })).id;
    const other = (await prisma.account.create({ data: { name: `AT o ${tag}`, ownerName: "O", email: `at-o.${tag}@example.test`, password: "x", planId: plan.id } })).id;
    const prop = (await prisma.property.create({ data: { accountId, name: "P", address: "Cebu", type: "apartment" } })).id;
    for (const u of ["1", "2", "3"]) {
      const unitId = (await prisma.unit.create({ data: { propertyId: prop, unitNumber: u, rentAmount: 3000, status: "occupied" } })).id;
      t.push((await prisma.tenant.create({ data: { unitId, name: `T${u}`, phone: phone(), moveInDate: new Date("2026-01-01"), portalPin: "x" } })).id);
    }
    const oprop = (await prisma.property.create({ data: { accountId: other, name: "O", address: "Cebu", type: "apartment" } })).id;
    const ounit = (await prisma.unit.create({ data: { propertyId: oprop, unitNumber: "9", rentAmount: 3000 } })).id;
    otherTenant = (await prisma.tenant.create({ data: { unitId: ounit, name: "Other", phone: phone(), moveInDate: new Date("2026-01-01"), portalPin: "x" } })).id;
  });
  after(async () => {
    await prisma?.$disconnect();
  });

  describe("automation for specific tenants", () => {
    test("only the account's own tenants can be picked; none = everyone", async () => {
      assert.deepEqual(await at.ownTenantIds(accountId, [t[0], otherTenant, t[0]]), [t[0]]);
      assert.equal(await at.ownTenantIds(accountId, undefined), undefined);
      assert.equal(at.appliesTo(null, t[2]), true);
      assert.equal(at.appliesTo([t[0]], t[2]), false);
    });

    test("the daily run messages only the chosen tenants", async () => {
      const now = new Date();
      const day = new Date(now.getTime() + 8 * 3600_000).getUTCDate();
      const a = await prisma.automation.create({
        data: { accountId, name: "Only two", trigger: "day_of_month", offsetDays: day, audience: "tenant", channels: ["in_app"], subject: "Hi", message: "Hello {{first_name}}", onlyUnpaid: false, tenantIds: [t[0], t[2]] },
      });
      await auto.runAutomationSweep(now, accountId);
      const runs = await prisma.automationRun.findMany({ where: { automationId: a.id } });
      assert.deepEqual(runs.map((r) => r.tenantId).sort(), [t[0], t[2]].sort());
    });
  });
}
