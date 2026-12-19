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

    test("a final statement is kept for the office only, and nothing is erased if it can't be saved", async () => {
      const archive = await import("@/lib/tenant-archive");
      const files = await import("@/lib/collections/files");
      const list = await archive.savedStatements(accountId);
      assert.equal(list.length, 1);
      assert.match(list[0].name, /^Jamilah Quima - Rodja Unit 1 - /);
      const pdf = await prisma.storedFile.findUniqueOrThrow({ where: { id: list[0].pdfId! } });
      assert.equal(Buffer.from((await files.readFileBytes(pdf))!).subarray(0, 5).toString(), "%PDF-");
      assert.equal(files.canReadFile(owner, pdf), true);
      assert.equal(files.canReadFile(other, pdf), false);
      assert.equal(files.canReadFile({ kind: "TENANT", id: keepId, role: "TENANT", accountId, tenantId: keepId }, pdf), false);
      const { default: ExcelJS } = await import("exceljs");
      const wb = new ExcelJS.Workbook();
      const xlsx = await prisma.storedFile.findUniqueOrThrow({ where: { id: list[0].xlsxId! } });
      await wb.xlsx.load(Buffer.from((await files.readFileBytes(xlsx))!) as never);
      assert.ok(wb.worksheets.some((w) => w.name === "Monthly bill tracker"));

      const ids = [list[0].pdfId!, list[0].xlsxId!];
      await assert.rejects(archive.deleteSavedStatement(staff, ids), /Only the owner/);
      await assert.rejects(archive.deleteSavedStatement(other, ids), /not found/i);
      await archive.deleteSavedStatement(owner, ids);
      assert.deepEqual(await archive.savedStatements(accountId), []);

      // Storage down: the tenant and their records stay.
      const t = await prisma.tenant.create({ data: { unitId, name: "Storage Down", phone: `0921${String(Date.now()).slice(-7)}`, moveInDate: new Date(), portalPin: "x", deletedAt: new Date(), isActive: false } });
      await prisma.monthlyLedger.create({ data: { tenantId: t.id, month: "2026-12", rentAmount: 1 } });
      const create = prisma.storedFile.create;
      const broken = prisma.storedFile as unknown as { create: unknown };
      broken.create = async () => { throw new Error("storage down"); };
      try { await assert.rejects(trash.purgeTenant(owner, t.id), /wasn't deleted/); } finally { broken.create = create; }
      assert.equal(await prisma.monthlyLedger.count({ where: { tenantId: t.id } }), 1);
      await trash.purgeTenant(owner, t.id);
      assert.equal((await archive.savedStatements(accountId)).length, 1);
    });

    test("delete all: the owner's trash, and the admin's across accounts; active tenants are never touched", async () => {
      const mk = async (name: string, deleted: boolean, account = accountId) => {
        const prop = await prisma.property.findFirstOrThrow({ where: { accountId: account } }).catch(async () => prisma.property.create({ data: { accountId: account, name: "P2", address: "Cebu", type: "apartment" } }));
        const u = await prisma.unit.create({ data: { propertyId: prop.id, unitNumber: name, rentAmount: 1000 } });
        const t = await prisma.tenant.create({ data: { unitId: u.id, name, phone: `09${String(Date.now()).slice(-6)}${Math.floor(Math.random() * 1000).toString().padStart(3, "0")}`, moveInDate: new Date(), portalPin: "x", ...(deleted ? { deletedAt: new Date(), isActive: false } : {}) } });
        await prisma.payment.create({ data: { tenantId: t.id, amount: 1000, month: "2026-12", dueDate: new Date(), status: "approved" } });
        return t.id;
      };
      const a1 = await mk("Gone A", true), a2 = await mk("Gone B", true);
      await assert.rejects(trash.purgeAllDeleted(staff), /Only the owner/);
      assert.deepEqual(await trash.purgeAllDeleted(owner), { deleted: 2 });
      assert.equal(await prisma.tenant.count({ where: { id: { in: [a1, a2] } } }), 0);
      assert.equal(await prisma.tenant.count({ where: { id: keepId } }), 1, "active tenant kept");

      const otherAccount = other.accountId;
      const o1 = await mk("Other gone", true, otherAccount), o2 = await mk("Other active", false, otherAccount);
      const mine = await mk("Mine gone", true);
      assert.deepEqual(await trash.adminPurgeDeleted([o2]), { deleted: 0 }, "an active tenant id is ignored");
      const r = await trash.adminPurgeDeleted();
      assert.ok(r.deleted >= 2);
      assert.equal(await prisma.tenant.count({ where: { id: { in: [o1, mine] } } }), 0);
      assert.equal(await prisma.tenant.count({ where: { id: o2 } }), 1);
    });
  });
}
