// Database tests for the advanced billing rules (accounts with
// Account.advancedBilling), with fictional data.
//
//   TEST_DATABASE_URL=postgresql://... npm run test:integration

import { before, after, describe, test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test("advanced billing integration tests skipped (set TEST_DATABASE_URL)", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = url;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.RESEND_API_KEY;
  run();
}

function run() {
  const tag = `adv${Date.now().toString(36)}`;
  type Actor = import("@/lib/collections/actor").Actor;
  let prisma: typeof import("@/lib/prisma").prisma;
  let profile: typeof import("@/lib/collections/profile");
  let rooms: typeof import("@/lib/collections/rooms");
  let statements: typeof import("@/lib/collections/statements");
  let payments: typeof import("@/lib/collections/payments");
  let ledger: typeof import("@/lib/collections/ledger");
  let views: typeof import("@/lib/collections/views");
  let meters: typeof import("@/lib/collections/meters");
  let baselines: typeof import("@/lib/collections/baselines");
  let jobs: typeof import("@/lib/collections/advanced-jobs");
  let advanced: typeof import("@/lib/collections/advanced");
  let reports: typeof import("@/lib/finance/reports");
  let clone: typeof import("@/lib/admin-clone-account");

  let accountId: string, plainAccountId: string, propertyId: string, plainPropertyId: string;
  let owner: Actor, staff: Actor, plainOwner: Actor, caretaker: Actor;
  const units: Record<string, string> = {};
  const tenants: Record<string, string> = {};
  const tenantActor = (k: string): Actor => ({ kind: "TENANT", id: tenants[k], role: "TENANT", accountId, tenantId: tenants[k] });
  const DEC5 = new Date("2026-12-05T02:00:00Z");
  const png = () => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array.from({ length: 48 }, () => Math.floor(Math.random() * 256))])], "shot.png", { type: "image/png" });

  async function tenant(key: string, unit: string, opts: { occupants?: number | null; moveIn?: string; cycle?: string | null } = {}) {
    const t = await prisma.tenant.create({
      data: {
        unitId: units[unit],
        name: `Tenant ${key}`,
        email: `${key}.${tag}@example.test`,
        phone: `+63918${tag}${key}`.slice(0, 30),
        moveInDate: new Date(`${opts.moveIn ?? "2026-06-01"}T00:00:00+08:00`),
        portalPin: "$2a$10$test",
        occupantCount: opts.occupants === undefined ? 1 : opts.occupants,
      },
    });
    tenants[key] = t.id;
    if (opts.cycle) await rooms.updateTenantBilling(owner, t.id, { billingCycleKey: opts.cycle });
    return t;
  }

  async function profileWithProperty() {
    return prisma.billingProfile.findUniqueOrThrow({ where: { propertyId }, include: { property: { select: { name: true } } } });
  }

  before(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    profile = await import("@/lib/collections/profile");
    rooms = await import("@/lib/collections/rooms");
    statements = await import("@/lib/collections/statements");
    payments = await import("@/lib/collections/payments");
    ledger = await import("@/lib/collections/ledger");
    views = await import("@/lib/collections/views");
    meters = await import("@/lib/collections/meters");
    baselines = await import("@/lib/collections/baselines");
    jobs = await import("@/lib/collections/advanced-jobs");
    advanced = await import("@/lib/collections/advanced");
    reports = await import("@/lib/finance/reports");
    clone = await import("@/lib/admin-clone-account");
    (await import("@/lib/collections/clock")).setClockForTests(new Date("2027-03-01T02:00:00Z"));

    const plan = await prisma.plan.create({ data: { name: `Adv ${tag}`, price: 3500, maxUnits: 100, maxTenants: 100, maxProperties: 10, features: [] } });
    const acct = await prisma.account.create({ data: { name: `Dawson ${tag}`, ownerName: "Owner", email: `owner.${tag}@example.test`, password: "x", planId: plan.id, advancedBilling: true } });
    const plain = await prisma.account.create({ data: { name: `Plain ${tag}`, ownerName: "Plain", email: `plain.${tag}@example.test`, password: "x", planId: plan.id } });
    accountId = acct.id;
    plainAccountId = plain.id;
    owner = { kind: "ADMIN", id: accountId, role: "LANDLORD", accountId };
    const st = await prisma.user.create({ data: { accountId, email: `staff.${tag}@example.test`, password: "x", name: "Manager", role: "STAFF" } });
    staff = { kind: "ADMIN", id: st.id, role: "STAFF", accountId };
    plainOwner = { kind: "ADMIN", id: plainAccountId, role: "LANDLORD", accountId: plainAccountId };
    const prop = await prisma.property.create({ data: { accountId, name: "Dawson (adv test)", address: "Consolacion", type: "apartment" } });
    const plainProp = await prisma.property.create({ data: { accountId: plainAccountId, name: "Plain place", address: "x", type: "apartment" } });
    propertyId = prop.id;
    plainPropertyId = plainProp.id;
    for (const u of ["101", "102", "103", "104", "105", "201"]) units[u] = (await prisma.unit.create({ data: { propertyId, unitNumber: u, rentAmount: 5700, status: "occupied" } })).id;
    units.plain = (await prisma.unit.create({ data: { propertyId: plainPropertyId, unitNumber: "P1", rentAmount: 5000 } })).id;
    const ct = await prisma.user.create({ data: { accountId, email: `jojo.${tag}@example.test`, password: "x", name: "Jojo", role: "CARETAKER" } });
    await prisma.caretakerProperty.create({ data: { userId: ct.id, propertyId } });
    caretaker = { kind: "CARETAKER", id: ct.id, role: "CARETAKER", accountId };
  });

  after(async () => {
    await prisma?.$disconnect();
  });

  describe("only accounts with advanced billing", () => {
    test("a standard account can't turn the rules on or assign billing days", async () => {
      await profile.upsertProfile(plainOwner, plainPropertyId, { enabled: true });
      await assert.rejects(profile.upsertProfile(plainOwner, plainPropertyId, { assignedCycleBilling: true }), /aren't available/);
      await assert.rejects(profile.applyRecommendedAdvancedRules(plainOwner, plainPropertyId), /aren't available/);
      const t = await prisma.tenant.create({ data: { unitId: units.plain, name: "P", phone: `+63919${tag}`.slice(0, 30), moveInDate: new Date(), portalPin: "x" } });
      await assert.rejects(rooms.updateTenantBilling(plainOwner, t.id, { billingCycleKey: "A" }), /aren't available/);
      const rules = await advanced.rulesFor(await profile.getProfile(plainPropertyId));
      assert.equal(rules.on, false);
    });

    test("recommended rules apply; staff can't set the commission", async () => {
      await profile.applyRecommendedAdvancedRules(owner, propertyId);
      const p = (await profile.getProfile(propertyId))!;
      assert.equal(p.assignedCycleBilling, true);
      assert.equal(p.generateDaysBefore, 10);
      assert.equal(p.distributeDaysBefore, 7);
      assert.equal(p.overdueReminderDaysAfter, 6);
      assert.equal(p.penaltyEnabled, false);
      assert.equal(p.prorationPolicy, "CALENDAR_MONTH_WHOLE_PESO");
      assert.equal(p.commissionRateBps, 800);
      await assert.rejects(profile.upsertProfile(staff, propertyId, { commissionRateBps: 1000 }), /owner/);
      await profile.upsertProfile(staff, propertyId, { autoAcceptPayments: true }); // staff may change other rules
    });
  });

  describe("assigned 15th / 30th billing", () => {
    test("one monthly statement per tenant on their own day; tenants without a day are listed", async () => {
      for (const u of ["101", "102", "103", "104"]) {
        await rooms.addRecurringCharge(owner, units[u], { type: "RENT", description: "Room rent", amountCentavos: u === "102" ? 550000 : 570000, amountBasis: "MONTHLY_SPLIT", frequency: "EVERY_CYCLE", intervalMonths: 1, startMonth: "2026-06" });
      }
      await rooms.addRecurringCharge(owner, units["101"], { type: "INTERNET", description: "Internet", amountCentavos: 50000, amountBasis: "PER_OCCURRENCE", frequency: "MONTHLY", intervalMonths: 1, startMonth: "2026-06" });
      await tenant("a", "101", { occupants: 2, cycle: "A" });
      await tenant("b", "102", { occupants: 1, cycle: "B" });
      await tenant("c", "103", { occupants: 1, cycle: null });
      await tenant("d", "104", { occupants: 1, moveIn: "2026-12-20", cycle: "A" });

      const genA = await statements.generateStatements(owner, propertyId, "2026-12-A", { now: DEC5 });
      const byKey = (k: string) => genA.results.find((r) => r.tenantId === tenants[k]);
      assert.equal(byKey("a")?.outcome, "created");
      assert.equal(byKey("c")?.outcome, "needs_cycle");
      assert.equal(byKey("b"), undefined);
      assert.equal(genA.schedule.periodEnd, "2027-01-14");
      assert.equal(genA.schedule.distributeOn, "2026-12-08");

      const stA = await prisma.statement.findFirstOrThrow({ where: { tenantId: tenants.a, periodKey: "2026-12-A" }, include: { charges: true } });
      const amount = (type: string) => stA.charges.filter((c) => c.type === type).reduce((s, c) => s + c.amountCentavos, 0);
      assert.equal(amount("RENT"), 570000); // full monthly rent, once
      assert.equal(amount("INTERNET"), 50000);
      assert.equal(amount("WATER"), 55000); // 2 occupants
      assert.equal(stA.charges.filter((c) => c.type === "RENT").length, 1);

      // Mid-period move-in: rent and water base prorated by calendar days, whole pesos.
      const stD = await prisma.statement.findFirstOrThrow({ where: { tenantId: tenants.d, periodKey: "2026-12-A" }, include: { charges: true } });
      assert.equal(stD.charges.find((c) => c.type === "RENT")!.amountCentavos, 478000);
      assert.equal(stD.charges.find((c) => c.type === "WATER")!.amountCentavos % 100, 0);

      // The 30th group: Feb falls on the 28th.
      const genFeb = await statements.generateStatements(owner, propertyId, "2027-02-B", { now: new Date("2027-02-18T02:00:00Z") });
      assert.equal(genFeb.schedule.cycleDate, "2027-02-28");
      assert.ok(genFeb.results.some((r) => r.tenantId === tenants.b && r.outcome === "created"));
      await statements.discardDraft(owner, genFeb.results.find((r) => r.tenantId === tenants.b)!.statementId!);
    });

    test("rerunning generation adds nothing", async () => {
      const again = await statements.generateStatements(owner, propertyId, "2026-12-A", { now: DEC5 });
      assert.ok(again.results.filter((r) => r.statementId).every((r) => r.chargesAdded === 0));
    });
  });

  describe("approval and scheduled release", () => {
    test("batch approval skips drafts that need an individual look", async () => {
      await prisma.tenant.update({ where: { id: tenants.d }, data: { occupantCount: null } });
      await prisma.charge.deleteMany({ where: { tenantId: tenants.d, type: "WATER", status: "DRAFT" } });
      const ids = (await prisma.statement.findMany({ where: { propertyId, periodKey: "2026-12-A", status: "DRAFT" }, select: { id: true } })).map((s) => s.id);
      const res = await statements.approveStatements(staff, ids, { now: DEC5 });
      const approved = await prisma.statement.findFirstOrThrow({ where: { tenantId: tenants.a, periodKey: "2026-12-A" } });
      assert.ok(approved.approvedAt, "tenant a approved");
      assert.equal(approved.status, "DRAFT", "approved before the release date stays a draft");
      const d = await prisma.statement.findFirstOrThrow({ where: { tenantId: tenants.d, periodKey: "2026-12-A" } });
      assert.equal(d.approvedAt, null, "draft with missing water skipped");
      assert.ok(res.find((r) => r.statementId === d.id)?.skipped?.some((s) => /Water missing/.test(s)));
    });

    test("released on D-7 whether or not approved, and the difference is recorded", async () => {
      const p = await profileWithProperty();
      const rules = advanced.rulesFrom(p, true);
      const early = await jobs.runAdvancedDaily(p, rules, "2026-12-07");
      assert.equal(early.released, 0);
      const out = await jobs.runAdvancedDaily(p, rules, "2026-12-08");
      assert.equal(out.released, 2);
      const a = await prisma.statement.findFirstOrThrow({ where: { tenantId: tenants.a, periodKey: "2026-12-A" } });
      const d = await prisma.statement.findFirstOrThrow({ where: { tenantId: tenants.d, periodKey: "2026-12-A" } });
      assert.equal(a.status, "PUBLISHED");
      assert.equal(a.releaseMode, "MANUAL");
      assert.equal(d.status, "PUBLISHED");
      assert.equal(d.releaseMode, "AUTO");
      assert.equal(d.approvedAt, null);
      assert.match(a.number!, /^SOA-202612-\d{5}$/);
      const again = await jobs.runAdvancedDaily(p, rules, "2026-12-08");
      assert.equal(again.released, 0);
    });
  });

  describe("payments: automatic acceptance, review, bank check", () => {
    test("a screenshot is accepted and credited at once; bank check stays separate", async () => {
      const r = await payments.submitTenantPayment(tenantActor("a"), { amountCentavos: 300000, method: "gcash", paidOn: "2026-12-10", referenceNumber: "GC-1", clientRequestId: `${tag}-a-1` }, png());
      assert.equal(r.payment.status, "APPROVED");
      assert.equal(r.payment.acceptedMode, "AUTO");
      assert.equal(r.payment.bankVerification, "NOT_CHECKED");
      assert.match(r.payment.receiptNumber!, /^PR-\d{6}$/);
      const l = await ledger.loadTenantLedger(prisma, tenants.a, "2026-12-20");
      assert.equal(l.netBalanceCentavos, 570000 + 50000 + 55000 - 300000);
      await payments.recordBankCheck(owner, r.payment.id, { status: "VERIFIED", bankPostedOn: "2026-12-11" });
      const after = await prisma.rentPayment.findUniqueOrThrow({ where: { id: r.payment.id } });
      assert.equal(after.bankVerification, "VERIFIED");
      assert.equal(after.status, "APPROVED");
    });

    test("a repeated reference number is held for review, and not asked for again", async () => {
      const r = await payments.submitTenantPayment(tenantActor("a"), { amountCentavos: 100000, method: "gcash", paidOn: "2026-12-11", referenceNumber: "GC-1", clientRequestId: `${tag}-a-2` }, png());
      assert.equal(r.payment.status, "PENDING");
      assert.match(r.payment.reviewFlag ?? "", /Reference number/);
      const v = await views.tenantBillingView(tenantActor("a"), new Date("2026-12-12T02:00:00Z"));
      assert.ok(v.enabled);
      if (v.enabled) {
        assert.equal(v.pendingReviewCentavos, 100000);
        assert.equal(v.amountRequestedCentavos, 375000 - 100000);
      }
    });

    test("cash: receiver recorded; verification needs the deposit slip", async () => {
      const r = await payments.recordAdminPayment(owner, tenants.d, { amountCentavos: 100000, method: "cash", paidOn: "2026-12-12", clientRequestId: `${tag}-d-cash` });
      assert.equal(r.payment.receivedBy, owner.id);
      await assert.rejects(payments.recordBankCheck(owner, r.payment.id, { status: "VERIFIED", depositedOn: "2026-12-13" }), /deposit slip/);
      const ok = await payments.recordBankCheck(owner, r.payment.id, { status: "VERIFIED", depositedOn: "2026-12-13", bankPostedOn: "2026-12-14" }, png());
      assert.equal(ok.bankVerification, "VERIFIED");
      assert.ok(ok.depositProofFileId);
    });
  });

  describe("commission", () => {
    test("8% of qualifying collections in the month they were applied", async () => {
      const month = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 7);
      const t = await reports.runReport(owner, "commission", { propertyId, from: month, to: month });
      const row = t.rows[0];
      assert.ok((row.qualifying as number) >= 400000);
      assert.equal(row.commission, Math.floor(((row.qualifying as number) * 800 + 5000) / 10000));
    });
  });

  describe("water: baselines, tiers, missed readings, skips", () => {
    test("usage isn't billable before the starting reading is approved", async () => {
      await rooms.updateRoomSettings(owner, units["101"], { meterId: `WM-101-${tag}` });
      await assert.rejects(baselines.submitBaseline(caretaker, { unitId: units["101"], value: "100", readingDate: "2027-01-10" }, null), /photo/);
      const b = await baselines.submitBaseline(caretaker, { unitId: units["101"], value: "100", readingDate: "2027-01-10", readingTime: "09:15" }, png());
      assert.equal(b.baselineStatus, "PENDING");
      const r1 = await meters.addMeterReading(caretaker, { unitId: units["101"], readingDate: "2027-01-20", value: "130" });
      assert.equal(r1.proposalId, null);
      assert.match(r1.reading.notes ?? "", /isn't approved/);
    });

    test("after approval, excess over the occupant allowance is proposed (₱35/m³)", async () => {
      const b = await prisma.meterReading.findFirstOrThrow({ where: { unitId: units["101"], isBaseline: true } });
      await baselines.decideBaseline(staff, b.id, "APPROVE");
      // 2 occupants: 17 m³ included. 130 → 149 = 19 m³ → 2 m³ × ₱35 = ₱70.
      const r = await meters.addMeterReading(caretaker, { unitId: units["101"], readingDate: "2027-02-20", value: "149" });
      const p = await prisma.waterExcessProposal.findUniqueOrThrow({ where: { id: r.proposalId! } });
      assert.equal(p.allowance.toString(), "17");
      assert.equal(p.proposedCentavos, 7000);
      assert.equal(p.missedInterval, false);
    });

    test("a correction stays aside until approved", async () => {
      await baselines.submitBaseline(caretaker, { unitId: units["101"], value: "101", readingDate: "2027-01-10" }, png());
      const official = await baselines.approvedBaseline(units["101"], `WM-101-${tag}`);
      assert.equal(official?.value.toString(), "100");
      const corr = await prisma.meterReading.findFirstOrThrow({ where: { unitId: units["101"], status: "PROPOSED" } });
      await baselines.decideBaseline(owner, corr.id, "APPROVE");
      assert.equal((await baselines.approvedBaseline(units["101"], `WM-101-${tag}`))?.value.toString(), "101");
    });

    test("a missed month can't be billed as calculated", async () => {
      await rooms.updateRoomSettings(owner, units["102"], { meterId: `WM-102-${tag}` });
      const b = await baselines.submitBaseline(owner, { unitId: units["102"], value: "50", readingDate: "2026-11-01" }, png());
      await baselines.decideBaseline(owner, b.id, "APPROVE");
      const r = await meters.addMeterReading(caretaker, { unitId: units["102"], readingDate: "2027-01-05", value: "70" });
      const p = await prisma.waterExcessProposal.findUniqueOrThrow({ where: { id: r.proposalId! } });
      assert.equal(p.missedInterval, true);
      await assert.rejects(meters.decideExcessProposal(owner, p.id, "APPROVE"), /reading was missed/);
      await meters.decideExcessProposal(owner, p.id, "APPROVE", "Agreed with tenant: half of the excess", 17500);
      assert.equal((await prisma.waterExcessProposal.findUniqueOrThrow({ where: { id: p.id } })).proposedCentavos, 17500);
    });

    test("an unreadable meter is skipped and flagged", async () => {
      await rooms.updateRoomSettings(owner, units["103"], { meterId: `WM-103-${tag}` });
      await baselines.skipMeter(caretaker, { unitId: units["103"], billingMonth: "2027-02", reason: "Sirado ang kwarto" });
      const rows = await baselines.baselineOverview(owner, propertyId, "2027-02");
      assert.equal(rows.find((r) => r.unitId === units["103"])?.skip?.reason, "Sirado ang kwarto");
    });
  });

  describe("new account with the same features", () => {
    test("copies settings and layout, never tenants or money", async () => {
      const res = await clone.cloneAccountFeatures(accountId, { name: `Copy ${tag}`, ownerName: "Copy Owner", email: `copy.${tag}@example.test`, password: "temporary-pass", copyProperties: true, lifetimeAccess: true });
      const copy = await prisma.account.findUniqueOrThrow({ where: { id: res.account.id }, include: { properties: { include: { units: true, billingProfile: true } } } });
      assert.equal(copy.advancedBilling, true);
      assert.equal(copy.lifetimeAccess, true);
      assert.equal(copy.properties.length, 1);
      assert.equal(copy.properties[0].units.length, 6);
      const bp = copy.properties[0].billingProfile!;
      assert.equal(bp.assignedCycleBilling, true);
      assert.equal(bp.commissionRateBps, 800);
      assert.equal(bp.nextStatementNumber, 1);
      assert.equal(await prisma.tenant.count({ where: { unit: { property: { accountId: copy.id } } } }), 0);
      await assert.rejects(clone.cloneAccountFeatures(accountId, { name: "x", ownerName: "y", email: `copy.${tag}@example.test`, password: "temporary-pass" }), /already registered/);
    });
  });
}
