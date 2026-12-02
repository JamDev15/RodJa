// Database-backed tests: removing rooms and keeping room status in step.
//
//   TEST_DATABASE_URL=postgresql://... npm run test:integration

import { before, after, describe, test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test("unit tests skipped (set TEST_DATABASE_URL)", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = url;
  delete process.env.RESEND_API_KEY;
  delete process.env.SEMAPHORE_API_KEY;
  run();
}

function run() {
  type Actor = import("@/lib/collections/actor").Actor;
  let prisma: typeof import("@/lib/prisma").prisma;
  let units: typeof import("@/lib/units");
  let trash: typeof import("@/lib/tenant-trash");
  const tag = `u${Date.now().toString(36)}`;
  let accountId: string, otherAccountId: string, propertyId: string;
  let admin: Actor;
  let n = 0;
  const phone = () => `0917${String(Date.now()).slice(-5)}${String(n++).padStart(2, "0")}`;
  const unit = async (num: string) => (await prisma.unit.create({ data: { propertyId, unitNumber: num, rentAmount: 6000 } })).id;
  const tenant = async (unitId: string, isActive = true) => {
    const t = await prisma.tenant.create({ data: { unitId, name: `T ${n}`, phone: phone(), moveInDate: new Date(), portalPin: "x", isActive } });
    if (isActive) await prisma.unit.update({ where: { id: unitId }, data: { status: "occupied" } });
    return t.id;
  };
  const free = () => prisma.unit.findMany({ where: { property: { accountId }, removedAt: null, tenants: { none: { isActive: true, deletedAt: null } } }, select: { unitNumber: true } });

  before(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    units = await import("@/lib/units");
    trash = await import("@/lib/tenant-trash");
    const plan = await prisma.plan.create({ data: { name: `U ${tag}`, price: 3500, maxUnits: -1, maxTenants: -1, maxProperties: -1, features: [] } });
    accountId = (await prisma.account.create({ data: { name: `U ${tag}`, ownerName: "O", email: `u.${tag}@example.test`, password: "x", planId: plan.id } })).id;
    otherAccountId = (await prisma.account.create({ data: { name: `U o ${tag}`, ownerName: "O", email: `u-o.${tag}@example.test`, password: "x", planId: plan.id } })).id;
    propertyId = (await prisma.property.create({ data: { accountId, name: "Rooms", address: "Cebu", type: "apartment" } })).id;
    admin = { kind: "ADMIN", id: "owner", role: "LANDLORD", accountId };
  });
  after(async () => {
    await prisma?.$disconnect();
  });

  describe("removing a room", () => {
    test("an empty room that never had a tenant is deleted", async () => {
      const id = await unit("Empty");
      assert.deepEqual(await units.removeUnit(otherAccountId, id), { ok: false, status: 404, error: "Unit not found" });
      assert.deepEqual(await units.removeUnit(accountId, id), { ok: true, removed: "deleted" });
      assert.equal(await prisma.unit.count({ where: { id } }), 0);
    });

    test("a room with a current tenant can't be removed", async () => {
      const id = await unit("Busy");
      await tenant(id);
      const r = await units.removeUnit(accountId, id);
      assert.equal(r.ok, false);
      assert.match(!r.ok ? r.error : "", /Move them out first/);
    });

    test("a room with past or deleted tenants is removed but their records stay", async () => {
      const id = await unit("Old");
      const past = await tenant(id, false);
      const r = await units.removeUnit(accountId, id);
      assert.deepEqual(r, { ok: true, removed: "archived" });
      const row = await prisma.unit.findUniqueOrThrow({ where: { id } });
      assert.ok(row.removedAt, "hidden, not erased");
      assert.equal(await prisma.tenant.count({ where: { id: past } }), 1, "past tenant kept");
      assert.equal((await units.removeUnit(accountId, id)).ok, false, "already removed");
      assert.ok(!(await free()).some((u) => u.unitNumber === "Old"), "not offered for new tenants");
    });

    test("a deleted tenant can't be restored into a removed room", async () => {
      const id = await unit("Trash");
      const t = await tenant(id);
      await trash.deleteTenant(admin, t);
      assert.deepEqual(await units.removeUnit(accountId, id), { ok: true, removed: "archived" });
      await assert.rejects(trash.restoreTenant(admin, t), /was removed/);
    });
  });

  describe("room status follows its tenants", () => {
    test("deleting the only tenant frees the room; restoring fills it again", async () => {
      const id = await unit("Sync");
      const t = await tenant(id);
      await trash.deleteTenant(admin, t);
      assert.equal((await prisma.unit.findUniqueOrThrow({ where: { id } })).status, "vacant");
      assert.ok((await free()).some((u) => u.unitNumber === "Sync"), "offered for a new tenant");
      await trash.restoreTenant(admin, t);
      assert.equal((await prisma.unit.findUniqueOrThrow({ where: { id } })).status, "occupied");
    });

    test("a room stuck on 'occupied' with no tenant is still offered for a new tenant", async () => {
      const id = await unit("Stuck");
      await prisma.unit.update({ where: { id }, data: { status: "occupied" } });
      assert.ok((await free()).some((u) => u.unitNumber === "Stuck"));
      await units.syncUnitStatus(id);
      assert.equal((await prisma.unit.findUniqueOrThrow({ where: { id } })).status, "vacant");
    });
  });
}
