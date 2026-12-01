// Database-backed tests for payment methods (GCash, Maya, banks, QR codes).
//
//   TEST_DATABASE_URL=postgresql://... npm run test:integration

import { before, after, test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test("payment method tests skipped (set TEST_DATABASE_URL)", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = url;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  run();
}

function run() {
  type Actor = import("@/lib/collections/actor").Actor;
  let prisma: typeof import("@/lib/prisma").prisma;
  let pm: typeof import("@/lib/payment-methods");
  let files: typeof import("@/lib/collections/files");
  const tag = `p${Date.now().toString(36)}`;
  let accountId: string, otherId: string, tenantId: string, otherTenantId: string;
  let admin: Actor, otherAdmin: Actor;
  const png = () => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array.from({ length: 32 }, () => Math.floor(Math.random() * 256))])], "qr.png", { type: "image/png" });

  before(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    pm = await import("@/lib/payment-methods");
    files = await import("@/lib/collections/files");
    const plan = await prisma.plan.create({ data: { name: `PM ${tag}`, price: 1, maxUnits: 10, maxTenants: 10, maxProperties: 2, features: [] } });
    accountId = (await prisma.account.create({ data: { name: `PM ${tag}`, ownerName: "Juan Santos", email: `pm.${tag}@example.test`, password: "x", planId: plan.id, gcashNumber: "09170000000" } })).id;
    otherId = (await prisma.account.create({ data: { name: `PM2 ${tag}`, ownerName: "O", email: `pm2.${tag}@example.test`, password: "x", planId: plan.id } })).id;
    for (const [acct, key] of [[accountId, "t"], [otherId, "o"]] as const) {
      const prop = await prisma.property.create({ data: { accountId: acct, name: "P", address: "A", type: "apartment" } });
      const unit = await prisma.unit.create({ data: { propertyId: prop.id, unitNumber: "1", rentAmount: 3000, status: "occupied" } });
      const t = await prisma.tenant.create({ data: { unitId: unit.id, name: "T", phone: `0918${String(Date.now()).slice(-6)}${key === "t" ? "1" : "2"}`, moveInDate: new Date(), portalPin: "x" } });
      if (key === "t") tenantId = t.id;
      else otherTenantId = t.id;
    }
    admin = { kind: "ADMIN", id: "owner", role: "LANDLORD", accountId };
    otherAdmin = { kind: "ADMIN", id: "o", role: "LANDLORD", accountId: otherId };
  });
  after(async () => {
    await prisma?.$disconnect();
  });

  test("before any are added, tenants see the old Settings details", async () => {
    const list = await pm.paymentMethodsFor(accountId);
    assert.deepEqual(list.map((m) => [m.label, m.accountNumber]), [["GCash", "09170000000"]]);
  });

  test("owner adds GCash with QR and a BDO account; checks are enforced", async () => {
    await assert.rejects(pm.createPaymentMethod(admin, { type: "BANK", accountName: "Juan", accountNumber: "123" }), /Bank is required/);
    await assert.rejects(pm.createPaymentMethod(admin, { type: "GCASH", accountName: "Juan", accountNumber: "abc" }), /mobile number/i);
    await assert.rejects(pm.createPaymentMethod(admin, { type: "VENMO", accountName: "J", accountNumber: "1" }), /Choose GCash/);
    const tenantActor: Actor = { kind: "TENANT", id: tenantId, role: "TENANT", accountId, tenantId };
    await assert.rejects(pm.createPaymentMethod(tenantActor, { type: "GCASH", accountName: "x", accountNumber: "09171234567" }), /access/i);
    await pm.createPaymentMethod(admin, { type: "GCASH", accountName: "Juan Santos", accountNumber: "0917 555 1234", qr: png() });
    await pm.createPaymentMethod(admin, { type: "BANK", bankName: "BDO", accountName: "Juan Santos", accountNumber: "0012-3456-7890" });
    const list = await pm.paymentMethodsFor(accountId);
    assert.deepEqual(list.map((m) => m.label), ["GCash", "BDO"], "real methods replace the old details");
    const acct = await prisma.account.findUniqueOrThrow({ where: { id: accountId } });
    assert.equal(acct.gcashNumber, "0917 555 1234", "emails/invoices pick up the new number");
    assert.match(acct.bankDetails ?? "", /BDO 0012-3456-7890 – Juan Santos/);
  });

  test("QR codes: every tenant of the account can see them, other accounts can't", async () => {
    const gcash = (await pm.paymentMethodsFor(accountId)).find((m) => m.type === "GCASH")!;
    const file = await prisma.storedFile.findUniqueOrThrow({ where: { id: gcash.qrFileId! } });
    assert.equal(await files.canReadFileAsync({ kind: "TENANT", id: tenantId, role: "TENANT", accountId, tenantId }, file), true);
    assert.equal(await files.canReadFileAsync({ kind: "TENANT", id: otherTenantId, role: "TENANT", accountId: otherId, tenantId: otherTenantId }, file), false);
    assert.equal(await files.canReadFileAsync(otherAdmin, file), false);
  });

  test("hide, reorder, remove; other accounts can't touch them", async () => {
    const [gcash, bdo] = await pm.paymentMethodsFor(accountId);
    await assert.rejects(pm.updatePaymentMethod(otherAdmin, gcash.id, { active: false }), /not found/i);
    await assert.rejects(pm.deletePaymentMethod(otherAdmin, gcash.id), /not found/i);
    await pm.movePaymentMethod(admin, bdo.id, "up");
    assert.deepEqual((await pm.paymentMethodsFor(accountId)).map((m) => m.label), ["BDO", "GCash"]);
    await pm.updatePaymentMethod(admin, gcash.id, { active: false });
    assert.deepEqual((await pm.paymentMethodsFor(accountId)).map((m) => m.label), ["BDO"]);
    assert.equal((await prisma.account.findUniqueOrThrow({ where: { id: accountId } })).gcashNumber, null, "hidden GCash leaves emails too");
    await pm.deletePaymentMethod(admin, gcash.id);
    assert.equal((await pm.paymentMethodsFor(accountId, { includeInactive: true })).length, 1);
  });
}
