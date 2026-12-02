// Database-backed tests: electricity provider choice and "tenants pay their
// own bill" on a property that doesn't use statement billing.
//
//   TEST_DATABASE_URL=postgresql://... npm run test:integration

import { before, after, describe, test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test("electric provider tests skipped (set TEST_DATABASE_URL)", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = url;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.RESEND_API_KEY;
  delete process.env.SEMAPHORE_API_KEY;
  run();
}

const png = () =>
  new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array.from({ length: 32 }, () => Math.floor(Math.random() * 256))])], "r.png", { type: "image/png" });

function run() {
  type Actor = import("@/lib/collections/actor").Actor;
  let prisma: typeof import("@/lib/prisma").prisma;
  let profile: typeof import("@/lib/collections/profile");
  let veco: typeof import("@/lib/collections/veco");
  let sweep: typeof import("@/lib/collections/sweep");
  const tag = `e${Date.now().toString(36)}`;
  let accountId: string, propertyId: string, dawsonId: string, tenantId: string;
  let admin: Actor, tenant: Actor, otherAdmin: Actor;

  before(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    profile = await import("@/lib/collections/profile");
    veco = await import("@/lib/collections/veco");
    sweep = await import("@/lib/collections/sweep");
    const plan = await prisma.plan.create({ data: { name: `EP ${tag}`, price: 1500, maxUnits: -1, maxTenants: -1, maxProperties: -1, features: [] } });
    accountId = (await prisma.account.create({ data: { name: `EP ${tag}`, ownerName: "O", email: `ep.${tag}@example.test`, password: "x", planId: plan.id } })).id;
    const other = await prisma.account.create({ data: { name: `EP o ${tag}`, ownerName: "O", email: `ep-o.${tag}@example.test`, password: "x", planId: plan.id } });
    propertyId = (await prisma.property.create({ data: { accountId, name: "Davao Apt", address: "Tagum", type: "apartment" } })).id;
    dawsonId = (await prisma.property.create({ data: { accountId, name: "Dawson", address: "Cebu", type: "apartment" } })).id;
    const unit = await prisma.unit.create({ data: { propertyId, unitNumber: "1", rentAmount: 3000, status: "occupied" } });
    tenantId = (await prisma.tenant.create({ data: { unitId: unit.id, name: "Tenant", phone: `0917${String(Date.now()).slice(-7)}`, moveInDate: new Date("2026-01-01T00:00:00+08:00"), portalPin: "x" } })).id;
    admin = { kind: "ADMIN", id: "owner", role: "LANDLORD", accountId };
    otherAdmin = { kind: "ADMIN", id: "o", role: "LANDLORD", accountId: other.id };
    tenant = { kind: "TENANT", id: tenantId, role: "TENANT", accountId, tenantId };
  });
  after(async () => {
    await prisma?.$disconnect();
  });

  describe("electricity provider and who pays", () => {
    test("owner picks DANECO and 'tenants pay their own bill' without statement billing", async () => {
      await assert.rejects(profile.upsertProfile(otherAdmin, propertyId, { electricProvider: "DANECO" }), /not found/i);
      const saved = await profile.upsertProfile(admin, propertyId, { electricProvider: "DANECO" });
      assert.equal(saved.electricProvider, "DANECO", "a picked provider isn't reset to VECO");
      assert.equal(saved.enabled, false, "statement billing stays off");
      await profile.upsertProfile(admin, propertyId, { vecoEnabled: true });
      const again = await profile.getProfile(propertyId);
      assert.equal(again?.electricProvider, "DANECO", "later saves keep the provider");
      assert.equal(again?.vecoEnabled, true);
    });

    test("a typed-in provider is saved as typed", async () => {
      const saved = await profile.upsertProfile(admin, dawsonId, { electricProvider: "BOHECO I" });
      assert.equal(saved.electricProvider, "BOHECO I");
    });

    test("tenant sees missing months and uploads a receipt", async () => {
      await prisma.billingProfile.update({ where: { propertyId }, data: { createdAt: new Date(Date.now() - 120 * 86400000) } }); // tracking began months ago
      const v = await veco.tenantElectricReceipts(tenant);
      assert.equal(v?.provider, "DANECO");
      assert.ok(v && v.missing.length > 0, "past months are missing");
      await veco.submitVecoReceipt(tenant, { billingMonth: v!.missing[0], amount: "850" }, png());
      const after = await veco.tenantElectricReceipts(tenant);
      assert.equal(after?.receipts.length, 1);
      assert.ok(!after!.missing.includes(v!.missing[0]));
    });

    test("daily sweep reminds about missing receipts but makes no statements", async () => {
      const r = await sweep.runCollectionsSweep();
      assert.equal(r.errors.filter((e) => e.startsWith(propertyId)).length, 0);
      assert.equal(await prisma.statement.count({ where: { propertyId } }), 0);
    });

    test("switching back to collecting turns receipt tracking off", async () => {
      await profile.upsertProfile(admin, propertyId, { vecoEnabled: false });
      assert.equal(await veco.tenantElectricReceipts(tenant), null);
      await assert.rejects(veco.submitVecoReceipt(tenant, { billingMonth: "2026-02" }, png()), /isn't turned on/);
    });
  });
}
