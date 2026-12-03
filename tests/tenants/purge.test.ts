// Database-backed tests: permanently deleting a tenant from Deleted tenants.
//
//   TEST_DATABASE_URL=postgresql://... npm run test:integration

import { before, after, describe, test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test("purge tests skipped (set TEST_DATABASE_URL)", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = url;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  run();
}

function run() {
  type Actor = import("@/lib/collections/actor").Actor;
  let prisma: typeof import("@/lib/prisma").prisma;
  let trash: typeof import("@/lib/tenant-trash");
  const tag = `pg${Date.now().toString(36)}`;
  let accountId: string, unitId: string, tenantId: string, keepId: string;
  let owner: Actor, staff: Actor, other: Actor;

  before(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    trash = await import("@/lib/tenant-trash");
    const plan = await prisma.plan.create({ data: { name: `PG ${tag}`, price: 1500, maxUnits: -1, maxTenants: -1, maxProperties: -1, features: [] } });
    accountId = (await prisma.account.create({ data: { name: `PG ${tag}`, ownerName: "O", email: `pg.${tag}@example.test`, password: "x", planId: plan.id } })).id;
    const otherId = (await prisma.account.create({ data: { name: `PG o ${tag}`, ownerName: "O", email: `pg-o.${tag}@example.test`, password: "x", planId: plan.id } })).id;
    const prop = (await prisma.property.create({ data: { accountId, name: "Rodja", address: "Cebu", type: "apartment" } })).id;
    unitId = (await prisma.unit.create({ data: { propertyId: prop, unitNumber: "1", rentAmount: 5000, status: "occupied" } })).id;
    tenantId = (await prisma.tenant.create({ data: { unitId, name: "Jamilah Quima", phone: `0917${String(Date.now()).slice(-7)}`, moveInDate: new Date(), portalPin: "x" } })).id;
    keepId = (await prisma.tenant.create({ data: { unitId, name: "Keep Me", phone: `0918${String(Date.now()).slice(-7)}`, moveInDate: new Date(), portalPin: "x" } })).id;
    await prisma.payment.create({ data: { tenantId, amount: 5000, month: "2026-12", dueDate: new Date(), status: "approved" } });
    await prisma.monthlyLedger.create({ data: { tenantId, month: "2026-12", rentAmount: 5000 } });
    await prisma.invoice.create({ data: { accountId, tenantId, type: "invoice", number: `INV-${tag}`, items: [], total: 5000, token: `tok-${tag}` } });
    await prisma.notice.create({ data: { tenantId, accountId, title: "Hi", content: "x", type: "general" } });
    await prisma.occupant.create({ data: { tenantId, accountId, name: "Sister", movedInOn: new Date(), createdBy: "owner" } });
    owner = { kind: "ADMIN", id: "o", role: "LANDLORD", accountId };
    staff = { kind: "ADMIN", id: "s", role: "STAFF", accountId };
    other = { kind: "ADMIN", id: "x", role: "LANDLORD", accountId: otherId };
  });
  after(async () => {
    await prisma?.$disconnect();
  });

  describe("permanent delete", () => {
    test("only tenants already in Deleted tenants, only by the owner, only in their account", async () => {
      await assert.rejects(trash.purgeTenant(owner, tenantId), /Delete the tenant first/);
      await trash.deleteTenant(owner, tenantId);
      await assert.rejects(trash.purgeTenant(staff, tenantId), /Only the owner/);
      await assert.rejects(trash.purgeTenant(other, tenantId), /not found/i);
    });

    test("erases the tenant and everything about them; others are untouched", async () => {
      await trash.purgeTenant(owner, tenantId);
      assert.equal(await prisma.tenant.count({ where: { id: tenantId } }), 0);
      for (const [name, n] of [
        ["payments", await prisma.payment.count({ where: { tenantId } })],
        ["bill tracker", await prisma.monthlyLedger.count({ where: { tenantId } })],
        ["invoices", await prisma.invoice.count({ where: { tenantId } })],
        ["notices", await prisma.notice.count({ where: { tenantId } })],
        ["household", await prisma.occupant.count({ where: { tenantId } })],
      ] as const) assert.equal(n, 0, name);
      assert.equal(await prisma.tenant.count({ where: { id: keepId } }), 1);
      assert.equal((await prisma.unit.findUniqueOrThrow({ where: { id: unitId } })).status, "occupied", "Keep Me is still in the unit");
    });
  });
}
