// Database-backed tests for the custom utility options: per-head water,
// electricity by sub-meter, provider name, and the Dawson setup staying fixed.
//
//   TEST_DATABASE_URL=postgresql://... node --import tsx --test tests/collections/utilities.test.ts

import { before, after, describe, test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test("utility tests skipped (set TEST_DATABASE_URL)", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = url;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  run();
}

function run() {
  let prisma: typeof import("@/lib/prisma").prisma;
  let profile: typeof import("@/lib/collections/profile");
  let rooms: typeof import("@/lib/collections/rooms");
  let statements: typeof import("@/lib/collections/statements");
  let electric: typeof import("@/lib/collections/electric");
  type Actor = import("@/lib/collections/actor").Actor;
  const tag = `u${Date.now().toString(36)}`;
  let admin: Actor, caretaker: Actor, otherAdmin: Actor;
  let propertyId: string, dawsonPropertyId: string;
  const units: Record<string, string> = {};
  const tenants: Record<string, string> = {};
  const DEC = new Date("2026-12-12T02:00:00Z");

  before(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    profile = await import("@/lib/collections/profile");
    rooms = await import("@/lib/collections/rooms");
    statements = await import("@/lib/collections/statements");
    electric = await import("@/lib/collections/electric");
    (await import("@/lib/collections/clock")).setClockForTests(new Date("2027-03-01T02:00:00Z"));
    const plan = await prisma.plan.create({ data: { name: `Test ${tag}`, price: 499, maxUnits: 100, maxTenants: 100, maxProperties: 10, features: [] } });
    const acct = await prisma.account.create({ data: { name: `RYC ${tag}`, ownerName: "Owner", email: `o.${tag}@example.test`, password: "x", planId: plan.id } });
    const other = await prisma.account.create({ data: { name: `Other ${tag}`, ownerName: "Other", email: `x.${tag}@example.test`, password: "x", planId: plan.id } });
    admin = { kind: "ADMIN", id: acct.id, role: "LANDLORD", accountId: acct.id };
    otherAdmin = { kind: "ADMIN", id: other.id, role: "LANDLORD", accountId: other.id };
    propertyId = (await prisma.property.create({ data: { accountId: acct.id, name: "RYC Dormittelle (test)", address: "Cebu", type: "dormitory" } })).id;
    dawsonPropertyId = (await prisma.property.create({ data: { accountId: acct.id, name: "Dawson-style (test)", address: "Cebu", type: "apartment" } })).id;
    for (const u of ["1", "2", "3"]) units[u] = (await prisma.unit.create({ data: { propertyId, unitNumber: u, rentAmount: 3000, status: "occupied" } })).id;
    units.d = (await prisma.unit.create({ data: { propertyId: dawsonPropertyId, unitNumber: "D1", rentAmount: 5000, status: "occupied" } })).id;
    const ct = await prisma.user.create({ data: { accountId: acct.id, email: `c.${tag}@example.test`, password: "x", name: "Caretaker", role: "CARETAKER" } });
    await prisma.caretakerProperty.create({ data: { userId: ct.id, propertyId } });
    caretaker = { kind: "CARETAKER", id: ct.id, role: "CARETAKER", accountId: acct.id };
    for (const [key, unit, occ] of [["a", "1", 3], ["b", "2", 1], ["c", "3", 2], ["d", "d", 2]] as const) {
      tenants[key] = (
        await prisma.tenant.create({
          data: { unitId: units[unit], name: `Tenant ${key}`, email: `${key}.${tag}@example.test`, phone: `+63918${tag}${key}`.slice(0, 30), moveInDate: new Date("2026-10-01T00:00:00+08:00"), portalPin: "x", occupantCount: occ },
        })
      ).id;
    }
    for (const u of ["1", "2", "3"]) {
      await rooms.addRecurringCharge(admin, units[u], { type: "RENT", description: "Room rent", amountCentavos: 300000, amountBasis: "MONTHLY_SPLIT", frequency: "EVERY_CYCLE", intervalMonths: 1, startMonth: "2026-10" });
    }
    await rooms.addRecurringCharge(admin, units.d, { type: "RENT", description: "Room rent", amountCentavos: 500000, amountBasis: "PER_CYCLE", frequency: "EVERY_CYCLE", intervalMonths: 1, startMonth: "2026-10" });
  });

  after(async () => {
    await prisma?.$disconnect();
  });

  describe("setup style", () => {
    test("new properties default to the Dawson setup and can't switch on sub-meter billing in it (provider can be chosen)", async () => {
      await profile.upsertProfile(admin, dawsonPropertyId, { enabled: true, waterEnabled: true, electricSubmeterEnabled: true, waterMode: "PER_HEAD", electricProvider: "MERALCO" });
      const p = await prisma.billingProfile.findUniqueOrThrow({ where: { propertyId: dawsonPropertyId } });
      assert.equal(p.setupStyle, "DAWSON");
      assert.equal(p.waterMode, "TIERED");
      assert.equal(p.electricSubmeterEnabled, false);
      assert.equal(p.electricProvider, "MERALCO", "the owner picks the provider from the Electric bill dropdown");
    });

    test("Dawson water is unchanged: ₱350 + ₱200 × (occupants − 1)", async () => {
      await statements.generateStatements(admin, dawsonPropertyId, "2026-12-A", { now: DEC });
      const w = await prisma.charge.findFirstOrThrow({ where: { tenantId: tenants.d, type: "WATER" } });
      assert.equal(w.amountCentavos, 55000);
    });

    test("custom: per-head water needs an amount before it can be switched on", async () => {
      await assert.rejects(profile.upsertProfile(admin, propertyId, { enabled: true, setupStyle: "CUSTOM", waterEnabled: true, waterMode: "PER_HEAD" }), /per person/);
      await profile.upsertProfile(admin, propertyId, {
        enabled: true,
        setupStyle: "CUSTOM",
        waterEnabled: true,
        waterMode: "PER_HEAD",
        waterPerHeadCentavos: 15000,
        electricProvider: "CEBECO",
        electricSubmeterEnabled: true,
      });
      const p = await prisma.billingProfile.findUniqueOrThrow({ where: { propertyId } });
      assert.equal(p.electricProvider, "CEBECO");
      assert.ok(p.electricSubmeterEnabled);
    });
  });

  describe("electricity by sub-meter", () => {
    test("needs a meter id; first reading is the baseline; usage becomes a pending charge", async () => {
      await assert.rejects(electric.addElectricReading(caretaker, { unitId: units["1"], readingDate: "2026-11-30", value: "1180" }), /meter ID/);
      for (const u of ["1", "2", "3"]) await rooms.updateRoomSettings(admin, units[u], { electricMeterId: `EM-${u}` });
      await electric.addElectricReading(caretaker, { unitId: units["1"], readingDate: "2026-11-30", value: "1180" });
      await electric.addElectricReading(caretaker, { unitId: units["2"], readingDate: "2026-11-30", value: "500" });
      await electric.addElectricReading(admin, { unitId: units["3"], readingDate: "2026-11-30", value: "20" });
      const r = await electric.addElectricReading(caretaker, { unitId: units["1"], readingDate: "2026-12-10", value: "1250" });
      assert.equal(r.reading.usage!.toString(), "70");
      assert.ok(r.chargeProposalId);
      await electric.addElectricReading(caretaker, { unitId: units["2"], readingDate: "2026-12-10", value: "533.3" });
      await assert.rejects(electric.addElectricReading(caretaker, { unitId: units["3"], readingDate: "2026-12-10", value: "10" }), /lower than the last/);
      await assert.rejects(electric.addElectricReading(caretaker, { unitId: units["1"], readingDate: "2026-12-05", value: "1300" }), /date order/);
      assert.equal(await prisma.electricCharge.count({ where: { propertyId, status: "PENDING" } }), 2);
    });

    test("nothing is billed before approval", async () => {
      await statements.generateStatements(admin, propertyId, "2026-12-A", { now: DEC });
      assert.equal(await prisma.charge.count({ where: { propertyId, type: "ELECTRICITY" } }), 0);
    });

    test("per-head water on the custom property: 3 people × ₱150 = ₱450", async () => {
      const w = await prisma.charge.findFirstOrThrow({ where: { tenantId: tenants.a, type: "WATER" } });
      assert.equal(w.amountCentavos, 45000);
      const w2 = await prisma.charge.findFirstOrThrow({ where: { tenantId: tenants.c, type: "WATER" } });
      assert.equal(w2.amountCentavos, 30000);
    });

    test("only the owner approves, at the rate they type; caretakers and other accounts can't", async () => {
      await assert.rejects(electric.approveElectricCharges(caretaker, propertyId, "12.50"), /access|permission|office/i);
      await assert.rejects(electric.approveElectricCharges(otherAdmin, propertyId, "12.50"));
      await assert.rejects(electric.approveElectricCharges(admin, propertyId, "-1"));
      const res = await electric.approveElectricCharges(admin, propertyId, "12.50");
      assert.equal(res.approved, 2);
      const a = await prisma.electricCharge.findFirstOrThrow({ where: { tenantId: tenants.a } });
      assert.equal(a.amountCentavos, 87500, "70 kWh × ₱12.50 = ₱875");
      const b = await prisma.electricCharge.findFirstOrThrow({ where: { tenantId: tenants.b } });
      assert.equal(b.amountCentavos, 41625, "33.3 kWh × ₱12.50 = ₱416.25");
      const p = await prisma.billingProfile.findUniqueOrThrow({ where: { propertyId } });
      assert.equal(p.electricLastRate!.toString(), "12.5", "rate is remembered for next month");
      await assert.rejects(electric.approveElectricCharges(admin, propertyId, "12.50"), /no pending/);
    });

    test("approved charges go on the next draft exactly once, even when regenerated", async () => {
      await statements.generateStatements(admin, propertyId, "2026-12-A", { now: DEC });
      await statements.generateStatements(admin, propertyId, "2026-12-A", { now: DEC });
      await statements.generateStatements(admin, propertyId, "2026-12-B", { now: new Date("2026-12-27T02:00:00Z") });
      const lines = await prisma.charge.findMany({ where: { tenantId: tenants.a, type: "ELECTRICITY" } });
      assert.equal(lines.length, 1);
      assert.equal(lines[0].amountCentavos, 87500);
      assert.match(lines[0].description, /70 kWh × ₱12\.5/);
      const linked = await prisma.electricCharge.findFirstOrThrow({ where: { tenantId: tenants.a } });
      assert.equal(linked.chargeId, lines[0].id);
    });

    test("removing the draft line frees it for the next draft; voiding a billed reading is refused", async () => {
      const line = await prisma.charge.findFirstOrThrow({ where: { tenantId: tenants.b, type: "ELECTRICITY" } });
      const reading = await prisma.electricReading.findFirstOrThrow({ where: { unitId: units["2"], readingDate: new Date("2026-12-10") } });
      await assert.rejects(electric.voidElectricReading(admin, reading.id, "typo"), /already on a bill/);
      await statements.removeDraftCharge(admin, line.id);
      assert.equal((await prisma.electricCharge.findFirstOrThrow({ where: { tenantId: tenants.b } })).chargeId, null);
      await statements.generateStatements(admin, propertyId, "2026-12-B", { now: new Date("2026-12-27T02:00:00Z") });
      assert.equal(await prisma.charge.count({ where: { tenantId: tenants.b, type: "ELECTRICITY" } }), 1);
    });

    test("rejecting needs a reason; a voided unbilled reading rejects its charge", async () => {
      const r = await electric.addElectricReading(caretaker, { unitId: units["3"], readingDate: "2026-12-20", value: "45" });
      await assert.rejects(electric.rejectElectricCharge(admin, r.chargeProposalId!, " "), /reason/);
      await electric.voidElectricReading(admin, r.reading.id, "Misread meter");
      const c = await prisma.electricCharge.findUniqueOrThrow({ where: { id: r.chargeProposalId! } });
      assert.equal(c.status, "REJECTED");
    });

    test("monthly bill sheet: Jam's November bill (₱3,307.25 ÷ 227 kWh), room 6 unticked", async () => {
      const units7: Record<string, string> = {};
      const nov = await prisma.property.create({ data: { accountId: admin.accountId, name: "Notebook building (test)", address: "Cebu", type: "apartment" } });
      await profile.upsertProfile(admin, nov.id, { enabled: true, setupStyle: "CUSTOM", electricSubmeterEnabled: true });
      const readings: [string, string, string][] = [["1", "2443", "2456"], ["2", "762", "771"], ["3", "1416", "1456"], ["4", "1013", "1057"], ["5", "2983", "3005"], ["6", "2918", "2919"], ["7", "2188", "2204"]];
      for (const [n] of readings) {
        units7[n] = (await prisma.unit.create({ data: { propertyId: nov.id, unitNumber: n, rentAmount: 3000, status: "occupied" } })).id;
        await rooms.updateRoomSettings(admin, units7[n], { electricMeterId: `N-${n}` });
        await prisma.tenant.create({ data: { unitId: units7[n], name: `Room ${n} tenant`, email: null, phone: `+63919${tag}${n}`.slice(0, 30), moveInDate: new Date("2026-10-01T00:00:00+08:00"), portalPin: "x", occupantCount: 1 } });
      }
      await assert.rejects(
        electric.submitElectricBill(admin, nov.id, { billAmount: "3,307.25", billKwh: "227", billingMonth: "2026-11", readingDate: "2026-12-01", rooms: [{ unitId: units7["1"], newValue: "2456" }] }),
        /old reading/,
        "first reading needs the old value",
      );
      const res = await electric.submitElectricBill(admin, nov.id, {
        billAmount: "3,307.25",
        billKwh: "227",
        billingMonth: "2026-11",
        readingDate: "2026-12-01",
        sendEmail: true,
        rooms: readings.map(([n, o, nw]) => ({ unitId: units7[n], oldValue: o, newValue: nw, include: n !== "6" })),
      });
      assert.equal(res.rate, "14.5694");
      const byRoom = Object.fromEntries(res.results.map((r) => [r.unitNumber, r]));
      assert.deepEqual(
        ["1", "2", "3", "4", "5", "7"].map((n) => byRoom[n].amountCentavos),
        [18940, 13112, 58278, 64105, 32053, 23311],
        "13, 9, 40, 44, 22, 16 kWh × ₱14.5694",
      );
      assert.equal(byRoom["6"].charged, false);
      assert.equal(res.chargedTotalCentavos, 18940 + 13112 + 58278 + 64105 + 32053 + 23311);
      assert.equal(res.emailed, 0, "no tenant emails on file");
      // Next month: old readings come from the database; a lower new reading is refused before anything is saved.
      await assert.rejects(
        electric.submitElectricBill(admin, nov.id, { billAmount: "3000", billKwh: "200", billingMonth: "2026-12", readingDate: "2027-01-01", rooms: [{ unitId: units7["1"], newValue: "2500" }, { unitId: units7["2"], newValue: "700" }] }),
        /lower than the old/,
      );
      assert.equal(await prisma.electricReading.count({ where: { unitId: units7["1"], readingDate: new Date("2027-01-01") } }), 0, "nothing half-saved");
      // It lands on the statement.
      await statements.generateStatements(admin, nov.id, "2026-12-B", { now: new Date("2026-12-27T02:00:00Z") });
      const lines = await prisma.charge.findMany({ where: { propertyId: nov.id, type: "ELECTRICITY" } });
      assert.equal(lines.length, 6);
    });

    test("monthly ledger property (no statement billing): fills the Electric column of the bill month", async () => {
      const prop = await prisma.property.create({ data: { accountId: admin.accountId, name: "Ledger building (test)", address: "Cebu", type: "apartment" } });
      const u1 = (await prisma.unit.create({ data: { propertyId: prop.id, unitNumber: "L1", rentAmount: 5000, status: "occupied" } })).id;
      const u2 = (await prisma.unit.create({ data: { propertyId: prop.id, unitNumber: "L2", rentAmount: 4000, status: "occupied" } })).id;
      const t1 = await prisma.tenant.create({ data: { unitId: u1, name: "Ledger One", email: null, phone: `+63920${tag}1`.slice(0, 30), moveInDate: new Date("2026-09-01T00:00:00+08:00"), portalPin: "x" } });
      const t2 = await prisma.tenant.create({ data: { unitId: u2, name: "Ledger Two", email: null, phone: `+63920${tag}2`.slice(0, 30), moveInDate: new Date("2026-09-01T00:00:00+08:00"), portalPin: "x" } });
      // Row for L1 already exists (rent entered by hand); L2 has none yet.
      await prisma.monthlyLedger.create({ data: { tenantId: t1.id, month: "2026-11", rentAmount: 5000, rentPaid: true, rentPaidAmount: 5000 } });
      const res = await electric.submitElectricBill(admin, prop.id, {
        billAmount: "3,307.25", billKwh: "227", billingMonth: "2026-11", readingDate: "2026-12-01",
        rooms: [{ unitId: u1, oldValue: "1416", newValue: "1456" }, { unitId: u2, oldValue: "1013", newValue: "1057" }],
      });
      assert.equal(res.mode, "LEDGER");
      const l1 = await prisma.monthlyLedger.findUniqueOrThrow({ where: { tenantId_month: { tenantId: t1.id, month: "2026-11" } } });
      assert.equal(l1.electricAmount, 582.78);
      assert.equal(l1.rentPaid, true, "existing rent payment untouched");
      const l2 = await prisma.monthlyLedger.findUniqueOrThrow({ where: { tenantId_month: { tenantId: t2.id, month: "2026-11" } } });
      assert.equal(l2.electricAmount, 641.05);
      assert.equal(l2.rentAmount, 0, "a new row holds only the electricity; rent isn't assumed owed");
      assert.equal(l2.rentPaid, true);
      assert.ok((await prisma.roomBilling.findUniqueOrThrow({ where: { unitId: u1 } })).electricMeterId, "meter id assigned automatically");
      // Ledger charges never go on a statement, even if statement billing is turned on later.
      const c = await prisma.electricCharge.findFirstOrThrow({ where: { tenantId: t1.id } });
      assert.equal(c.ledgerMonth, "2026-11");
      // A month already marked paid is protected.
      await prisma.monthlyLedger.update({ where: { id: l1.id }, data: { electricPaid: true, electricPaidAmount: 582.78 } });
      await assert.rejects(
        electric.submitElectricBill(admin, prop.id, { billAmount: "100", billKwh: "10", billingMonth: "2026-11", readingDate: "2026-12-05", rooms: [{ unitId: u1, newValue: "1460" }] }),
        /already marked paid/,
      );
    });

    test("statement-enabled property can bill the tracker for the chosen month with an atomic, retry-safe save", async () => {
      const property = await prisma.property.create({ data: { accountId: admin.accountId, name: "Tracker destination (test)", address: "Cebu", type: "apartment" } });
      await profile.upsertProfile(admin, property.id, { enabled: true, vecoEnabled: false });
      const fixtures = await Promise.all(["A", "B"].map(async (n) => {
        const unit = await prisma.unit.create({ data: { propertyId: property.id, unitNumber: n, rentAmount: 3500 } });
        const tenant = await prisma.tenant.create({ data: { unitId: unit.id, name: `Tracker ${n}`, phone: `+63922${tag}${n}`, moveInDate: new Date("2026-10-01T00:00:00+08:00"), portalPin: "x" } });
        return { unitId: unit.id, tenantId: tenant.id };
      }));
      const [first, second] = fixtures;
      const paid = await prisma.monthlyLedger.create({ data: { tenantId: second.tenantId, month: "2026-11", rentAmount: 3500, rentPaid: true, electricAmount: 90, electricPaid: true } });
      const payload = {
        billAmount: "3,307.25", billKwh: "227", billingMonth: "2026-11", readingDate: "2026-12-01",
        destination: "LEDGER" as const, sendEmail: false,
        rooms: [
          { unitId: first.unitId, oldValue: "2443", newValue: "2456" },
          { unitId: second.unitId, oldValue: "762", newValue: "771" },
        ],
      };
      await assert.rejects(electric.submitElectricBill(admin, property.id, payload), /already marked paid/);
      assert.equal(await prisma.electricBill.count({ where: { propertyId: property.id } }), 0);
      assert.equal(await prisma.electricReading.count({ where: { propertyId: property.id } }), 0);
      assert.equal(await prisma.monthlyLedger.count({ where: { tenantId: first.tenantId } }), 0);
      assert.equal((await prisma.monthlyLedger.findUniqueOrThrow({ where: { id: paid.id } })).electricAmount, 90);

      await prisma.monthlyLedger.update({ where: { id: paid.id }, data: { electricPaid: false } });
      const result = await electric.submitElectricBill(admin, property.id, payload);
      assert.equal(result.mode, "LEDGER");
      assert.deepEqual(result.results.map((r) => [r.tenantId, r.usage, r.amountCentavos]), [
        [first.tenantId, "13", 18940], [second.tenantId, "9", 13112],
      ]);
      await assert.rejects(electric.submitElectricBill(admin, property.id, payload), /already has a reading/);
      const entries = await prisma.monthlyLedger.findMany({ where: { tenantId: { in: fixtures.map((f) => f.tenantId) } } });
      assert.deepEqual(entries.map((e) => e.electricAmount).sort((a, b) => a! - b!), [131.12, 189.4]);
      assert.ok(entries.every((e) => e.month === "2026-11"));
      await statements.generateStatements(admin, property.id, "2026-12-B");
      assert.equal(await prisma.charge.count({ where: { propertyId: property.id, type: "ELECTRICITY" } }), 0);
    });

    test("history backups retain multiple months for both utilities and enforce property access", async () => {
      const { utilityHistory } = await import("@/lib/collections/utility-history");
      const { saveMonthlyWaterReading } = await import("@/lib/collections/monthly-water");
      const { sheetToCsv, sheetsToXlsx } = await import("@/lib/export/write");
      const property = await prisma.property.create({ data: { accountId: admin.accountId, name: "Utility history test", address: "Cebu", type: "apartment" } });
      const room = await prisma.unit.create({ data: { propertyId: property.id, unitNumber: "H-1", rentAmount: 1000 } });
      const tenant = await prisma.tenant.create({ data: { unitId: room.id, name: "History tenant", phone: `+63918${tag}H`, moveInDate: new Date("2026-10-01T00:00:00+08:00"), portalPin: "x" } });
      await rooms.updateRoomSettings(admin, room.id, { meterId: "WM-H1" });
      for (const [month, date, old, current] of [["2026-11", "2026-11-30", "100", "110"], ["2026-12", "2026-12-31", "110", "110"]] as const) {
        await electric.submitElectricBill(admin, property.id, {
          billAmount: "500", billKwh: "50", billingMonth: month, readingDate: date, sendEmail: false,
          rooms: [{ unitId: room.id, oldValue: old, newValue: current }],
        });
      }
      for (const [month, previous, current] of [["2026-11", "24", "27"], ["2026-12", "27", "30"]] as const) {
        const result = await saveMonthlyWaterReading(admin, { unitId: room.id, billingMonth: month, previous, current, rate: "36" });
        assert.equal(result.trackerTenantId, tenant.id);
      }

      const { sheet: electricSheet } = await utilityHistory(admin, property.id, "electric");
      const electricRows = electricSheet.rows.filter((row) => row.type === "Room reading" && row.billMonth);
      assert.deepEqual(electricRows.map((row) => [row.billMonth, row.previous, row.current, row.billed]), [
        ["2026-11", 100, 110, 100], ["2026-12", 110, 110, null],
      ]);
      assert.match(electricRows[1].note as string, /No usage/);
      assert.deepEqual(electricSheet.rows.filter((row) => row.type === "Building bill").map((row) => row.mainBill), [500, 500]);
      const { sheet: waterSheet } = await utilityHistory(admin, property.id, "water");
      assert.deepEqual(waterSheet.rows.map((row) => [row.billMonth, row.previous, row.current, row.billed]), [
        ["2026-11", 24, 27, 108], ["2026-12", 27, 30, 108],
      ]);
      for (const sheet of [electricSheet, waterSheet]) {
        assert.match(sheetToCsv(sheet), /2026-11/);
        assert.match(sheetToCsv(sheet), /2026-12/);
        const ExcelJS = (await import("exceljs")).default;
        const workbook = new ExcelJS.Workbook();
        const file = await sheetsToXlsx([sheet], { accountName: property.name, period: "All months" });
        await workbook.xlsx.load(new Uint8Array(file).buffer);
        const tab = workbook.getWorksheet(sheet.title)!;
        assert.equal(tab.getRow(2).getCell(2).value, "2026-11");
        assert.equal(tab.getRow(3).getCell(2).value, "2026-12");
      }
      await assert.rejects(utilityHistory(otherAdmin, property.id, "water"), /Property not found/);
      await assert.rejects(utilityHistory(caretaker, property.id, "electric"), /access/);
    });

    test("turning sub-meter billing off blocks new readings", async () => {
      await profile.upsertProfile(admin, propertyId, { electricSubmeterEnabled: false });
      await assert.rejects(electric.addElectricReading(caretaker, { unitId: units["1"], readingDate: "2027-01-10", value: "1300" }), /turned off/);
      await profile.upsertProfile(admin, propertyId, { electricSubmeterEnabled: true });
    });
  });
}
