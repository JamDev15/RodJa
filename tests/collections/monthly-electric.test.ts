// Database-backed tests for per-room electric bills (RYC).
//   TEST_DATABASE_URL=postgresql://... node --import tsx --test tests/collections/monthly-electric.test.ts

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { electricRate } from "@/lib/collections/electric-bill-math";

const url = process.env.TEST_DATABASE_URL;
const RYC = "cmx2ou4i8000008jpwmp4zqim";

test("electricRate accepts up to 4 decimals and refuses zero or junk", () => {
  assert.equal(electricRate("14.5694"), 145694);
  assert.equal(electricRate("₱15"), 150000);
  for (const bad of ["", "0", "-1", "1.23456", "abc"]) assert.equal(electricRate(bad), null);
});

if (!url) test("per-room electric tests skipped (set TEST_DATABASE_URL)", { skip: true }, () => {});
else {
  process.env.DATABASE_URL = url;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  run();
}

function run() {
  let prisma: typeof import("@/lib/prisma").prisma;
  let m: typeof import("@/lib/collections/monthly-electric");
  let electric: typeof import("@/lib/collections/electric");
  let clock: typeof import("@/lib/collections/clock");
  type Actor = import("@/lib/collections/actor").Actor;
  const tag = `e${Date.now().toString(36)}`;
  let ryc: Actor, other: Actor, propertyId: string, n = 0;

  async function room(accountId = RYC, occupied = true) {
    const pid = accountId === RYC ? propertyId : (await prisma.property.create({ data: { accountId, name: "Other", address: "x", type: "apartment" } })).id;
    const unitId = (await prisma.unit.create({ data: { propertyId: pid, unitNumber: `${++n}`, rentAmount: 3000 } })).id;
    const tenantId = occupied ? (await prisma.tenant.create({ data: { unitId, name: `T${n}`, phone: `+63${tag}${n}`, moveInDate: new Date("2026-09-01T00:00:00+08:00"), portalPin: "x" } })).id : "";
    return { unitId, tenantId };
  }
  const ledger = (tenantId: string, month: string) => prisma.monthlyLedger.findUnique({ where: { tenantId_month: { tenantId, month } } });

  before(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    m = await import("@/lib/collections/monthly-electric");
    electric = await import("@/lib/collections/electric");
    clock = await import("@/lib/collections/clock");
    clock.setClockForTests(new Date("2026-12-19T02:00:00Z"));
    const plan = await prisma.plan.create({ data: { name: tag, price: 1, maxUnits: 100, maxTenants: 100, maxProperties: 10, features: [] } });
    const data = (e: string) => ({ name: e, ownerName: "O", email: `${e}.${tag}@example.test`, password: "x", planId: plan.id });
    await prisma.account.upsert({ where: { id: RYC }, update: {}, create: { id: RYC, ...data("ryc") } });
    const o = await prisma.account.create({ data: data("other") });
    ryc = { kind: "ADMIN", id: RYC, role: "LANDLORD", accountId: RYC };
    other = { kind: "ADMIN", id: o.id, role: "LANDLORD", accountId: o.id };
    propertyId = (await prisma.property.create({ data: { accountId: RYC, name: `Rodja ${tag}`, address: "x", type: "dormitory" } })).id;
  });
  after(async () => { clock.setClockForTests(null); await prisma.$disconnect(); });

  describe("per-room electric bill", () => {
    test("bills consumption × rate to the tracker once; a retry never bills twice", async () => {
      const r = await room();
      const input = { unitId: r.unitId, billingMonth: "2026-12", previous: "1416", current: "1456", rate: "14.5694" };
      const first = await m.saveMonthlyElectricReading(ryc, input);
      assert.equal(first.charged, true);
      assert.equal((await ledger(r.tenantId, "2026-12"))?.electricAmount, 582.78);
      assert.equal((await m.saveMonthlyElectricReading(ryc, input)).readingId, first.readingId);
      assert.equal(await prisma.electricCharge.count({ where: { unitId: r.unitId } }), 1);
      await assert.rejects(m.saveMonthlyElectricReading(ryc, { ...input, current: "1460" }), /already has a reading/);
      const view = (await m.monthlyElectricView(ryc, propertyId)).find((x) => x.unitId === r.unitId)!;
      assert.equal(view.lastValue, "1456");
      assert.deepEqual(view.savedMonths, ["2026-12"]);
    });

    test("continues from a month saved with the main-bill sheet", async () => {
      const r = await room();
      await electric.submitElectricBill(ryc, propertyId, { billAmount: "1000", billKwh: "100", billingMonth: "2026-11", readingDate: "2026-12-01", sendEmail: false, rooms: [{ unitId: r.unitId, oldValue: "100", newValue: "120" }] });
      const view = (await m.monthlyElectricView(ryc, propertyId)).find((x) => x.unitId === r.unitId)!;
      assert.deepEqual([view.lastValue, view.savedMonths], ["120", ["2026-11"]]);
      const dec = { unitId: r.unitId, billingMonth: "2026-12", previous: "110", current: "150", rate: "10" };
      await assert.rejects(m.saveMonthlyElectricReading(ryc, dec), /must match/);
      await m.saveMonthlyElectricReading(ryc, { ...dec, previous: "120" });
      assert.equal((await ledger(r.tenantId, "2026-11"))?.electricAmount, 200);
      assert.equal((await ledger(r.tenantId, "2026-12"))?.electricAmount, 300);
    });

    test("a paid month is protected and nothing is half-saved", async () => {
      const r = await room();
      await prisma.monthlyLedger.create({ data: { tenantId: r.tenantId, month: "2026-12", rentAmount: 3000, rentPaid: false, electricAmount: 90, electricPaid: true } });
      await assert.rejects(m.saveMonthlyElectricReading(ryc, { unitId: r.unitId, billingMonth: "2026-12", previous: "1", current: "2", rate: "10" }), /already marked paid/);
      assert.equal(await prisma.electricReading.count({ where: { unitId: r.unitId } }), 0);
      assert.equal((await ledger(r.tenantId, "2026-12"))?.electricAmount, 90);
    });

    test("a vacant room keeps its reading without a bill, and it can be voided and redone", async () => {
      const r = await room(RYC, false);
      const res = await m.saveMonthlyElectricReading(ryc, { unitId: r.unitId, billingMonth: "2026-12", previous: "5", current: "9", rate: "10" });
      assert.equal(res.charged, false);
      assert.match(res.billingNote!, /vacant/);
      await electric.voidElectricReading(ryc, res.readingId, "typo");
      await m.saveMonthlyElectricReading(ryc, { unitId: r.unitId, billingMonth: "2026-12", previous: "5", current: "8", rate: "10" });
    });

    test("refuses bad input, other owners' rooms and accounts without this page", async () => {
      const r = await room();
      const ok = { unitId: r.unitId, billingMonth: "2026-12", previous: "10", current: "20", rate: "10" };
      await assert.rejects(m.saveMonthlyElectricReading(ryc, { ...ok, current: "9" }), /below/);
      await assert.rejects(m.saveMonthlyElectricReading(ryc, { ...ok, rate: "" }), /valid electric rate/);
      await assert.rejects(m.saveMonthlyElectricReading(ryc, { ...ok, billingMonth: "2027-01" }), /current or past/);
      const theirs = await room(other.accountId);
      await assert.rejects(m.saveMonthlyElectricReading(ryc, { ...ok, unitId: theirs.unitId }), /Room not found/);
      await assert.rejects(m.saveMonthlyElectricReading(other, { ...ok, unitId: theirs.unitId }), /turned on/);
    });
  });
}
