// Database-backed tests for the activity history and the tenant trash.
//
//   TEST_DATABASE_URL=postgresql://... npm run test:integration

import { before, after, test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test("activity tests skipped (set TEST_DATABASE_URL)", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = url;
  run();
}

function run() {
  type Actor = import("@/lib/collections/actor").Actor;
  let prisma: typeof import("@/lib/prisma").prisma;
  let view: typeof import("@/lib/activity-view");
  let trash: typeof import("@/lib/tenant-trash");
  let activity: typeof import("@/lib/activity");
  const tag = `a${Date.now().toString(36)}`;
  let accountId: string, otherId: string, tenantId: string, unitId: string;
  let admin: Actor, otherAdmin: Actor;

  before(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    view = await import("@/lib/activity-view");
    trash = await import("@/lib/tenant-trash");
    activity = await import("@/lib/activity");
    const plan = await prisma.plan.create({ data: { name: `AC ${tag}`, price: 1, maxUnits: 10, maxTenants: 10, maxProperties: 2, features: [] } });
    accountId = (await prisma.account.create({ data: { name: `AC ${tag}`, ownerName: "Juan", email: `ac.${tag}@example.test`, password: "secret-hash", planId: plan.id } })).id;
    otherId = (await prisma.account.create({ data: { name: `AC2 ${tag}`, ownerName: "O", email: `ac2.${tag}@example.test`, password: "x", planId: plan.id } })).id;
    const prop = await prisma.property.create({ data: { accountId, name: "Jam Apt", address: "Cebu", type: "apartment" } });
    unitId = (await prisma.unit.create({ data: { propertyId: prop.id, unitNumber: "1", rentAmount: 3000, status: "occupied" } })).id;
    tenantId = (await prisma.tenant.create({ data: { unitId, name: "Ana Reyes", phone: `0917${String(Date.now()).slice(-7)}`, moveInDate: new Date(), portalPin: "1234-hash" } })).id;
    admin = { kind: "ADMIN", id: "owner", role: "LANDLORD", accountId };
    otherAdmin = { kind: "ADMIN", id: "o", role: "LANDLORD", accountId: otherId };
  });
  after(async () => {
    await prisma?.$disconnect();
  });

  test("adds, changes and removals are recorded with before → after, never secrets", async () => {
    await prisma.unit.update({ where: { id: unitId }, data: { rentAmount: 3500 } });
    await prisma.tenant.update({ where: { id: tenantId }, data: { portalPin: "new-hash" } }); // only a secret changed
    const { items } = await view.listActivity(accountId, {});
    const rent = items.find((i) => i.model === "Unit" && i.action === "UPDATE")!;
    assert.deepEqual(rent.changes.find(([k]) => k === "rentAmount")?.slice(1), [3000, 3500]);
    assert.ok(items.some((i) => i.model === "Tenant" && i.action === "CREATE" && i.label === "Ana Reyes"));
    assert.ok(!items.some((i) => i.model === "Tenant" && i.action === "UPDATE"), "a PIN-only change isn't shown");
    const all = JSON.stringify(await prisma.activityLog.findMany({ where: { accountId } }));
    assert.ok(!/1234-hash|new-hash|secret-hash/.test(all), "no PINs or passwords stored");
    const other = await view.listActivity(otherId, {});
    assert.ok(other.items.every((i) => i.model === "Account"), "another account only sees its own changes");
  });

  test("a rolled-back transaction leaves no history", async () => {
    const before = await prisma.activityLog.count({ where: { accountId } });
    await assert.rejects(prisma.$transaction(async (tx) => {
      await tx.unit.update({ where: { id: unitId }, data: { rentAmount: 9999 } });
      throw new Error("boom");
    }));
    assert.equal(await prisma.activityLog.count({ where: { accountId } }), before);
    await prisma.$transaction(async (tx) => {
      await tx.unit.update({ where: { id: unitId }, data: { rentAmount: 3600 } });
    });
    const latest = await prisma.activityLog.findFirstOrThrow({ where: { accountId, model: "Unit" }, orderBy: { createdAt: "desc" } });
    assert.deepEqual((latest.changes as Record<string, unknown>).rentAmount, [3500, 3600], "before value read inside the transaction");
  });

  test("tenant trash: delete hides and blocks; restore brings them back; history shows both", async () => {
    await assert.rejects(trash.deleteTenant(otherAdmin, tenantId), /not found/i);
    await trash.deleteTenant(admin, tenantId);
    let t = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    assert.ok(t.deletedAt);
    assert.equal(t.isActive, false, "can't log in or get reminders");
    await assert.rejects(trash.deleteTenant(admin, tenantId), /already deleted/i);
    await trash.restoreTenant(admin, tenantId);
    t = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    assert.equal(t.deletedAt, null);
    assert.equal(t.isActive, true, "back to how they were");
    const mine = await view.listActivity(accountId, { tenantId });
    const actions = mine.items.map((i) => i.action);
    assert.ok(actions.includes("DELETE") && actions.includes("RESTORE"));
  });

  test("filters and the spreadsheet download", async () => {
    const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
    assert.ok((await view.listActivity(accountId, { from: today, to: today, area: "Properties" })).total >= 2);
    assert.equal((await view.listActivity(accountId, { from: "2001-01-01", to: "2001-01-02" })).total, 0);
    const sheet = await view.activitySheet(accountId, { q: "Ana" });
    assert.ok(sheet.rows.length >= 3);
    assert.ok(sheet.rows.every((r) => r.who), "every line says who");
  });

  test("diff ignores read markers and redacts secrets", () => {
    assert.deepEqual(activity.diff({ lastReadAt: 1, password: "a", name: "x" }, { lastReadAt: 2, password: "b", name: "y" }), { name: ["x", "y"] });
  });
}
