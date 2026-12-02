// Database-backed tests: bill reminders set up as automations, per-bill
// amounts, and switching the built-in reminders off.
//
//   TEST_DATABASE_URL=postgresql://... npm run test:integration

import { before, after, describe, test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test("bill reminder tests skipped (set TEST_DATABASE_URL)", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = url;
  delete process.env.RESEND_API_KEY;
  delete process.env.SEMAPHORE_API_KEY;
  run();
}

function run() {
  let prisma: typeof import("@/lib/prisma").prisma;
  let setup: typeof import("@/lib/bill-reminder-setup");
  let auto: typeof import("@/lib/automations");
  let billRem: typeof import("@/lib/bill-reminders");
  const tag = `br${Date.now().toString(36)}`;
  let accountId: string, withElectric: string, rentOnly: string;
  let n = 0;
  const phone = () => `0917${String(Date.now()).slice(-5)}${String(n++).padStart(2, "0")}`;
  // Due "3 days from today" in Manila time, so a 3-days-before reminder fires today.
  const now = new Date();
  const dueIn3 = new Date(now.getTime() + 8 * 3600_000 + 3 * 86400_000);
  const dueDay = dueIn3.getUTCDate();
  const dueMonth = dueIn3.toISOString().slice(0, 7);

  before(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    setup = await import("@/lib/bill-reminder-setup");
    auto = await import("@/lib/automations");
    billRem = await import("@/lib/bill-reminders");
    const plan = await prisma.plan.create({ data: { name: `BR ${tag}`, price: 1500, maxUnits: -1, maxTenants: -1, maxProperties: -1, features: [] } });
    accountId = (await prisma.account.create({ data: { name: `BR ${tag}`, ownerName: "O", email: `br.${tag}@example.test`, password: "x", planId: plan.id } })).id;
    const prop = (await prisma.property.create({ data: { accountId, name: "P", address: "Cebu", type: "apartment" } })).id;
    const u1 = (await prisma.unit.create({ data: { propertyId: prop, unitNumber: "1", rentAmount: 3000, status: "occupied" } })).id;
    const u2 = (await prisma.unit.create({ data: { propertyId: prop, unitNumber: "2", rentAmount: 4000, status: "occupied" } })).id;
    withElectric = (await prisma.tenant.create({ data: { unitId: u1, name: "Ana", phone: phone(), moveInDate: new Date("2026-01-01"), portalPin: "x", dueDay } })).id;
    rentOnly = (await prisma.tenant.create({ data: { unitId: u2, name: "Ben", phone: phone(), moveInDate: new Date("2026-01-01"), portalPin: "x", dueDay } })).id;
    await prisma.monthlyLedger.create({ data: { tenantId: withElectric, month: dueMonth, rentAmount: 3000, electricAmount: 650 } });
  });
  after(async () => {
    await prisma?.$disconnect();
  });

  describe("bill reminders", () => {
    test("quick setup makes before / on-due reminders per bill, and re-running doesn't duplicate", async () => {
      const input = { bills: ["rent", "electric"] as ("rent" | "electric")[], daysBefore: 3, onDue: true, daysAfter: 0, channels: ["in_app" as const], alsoOwner: false, tenantIds: null, turnOffBuiltIn: true };
      const first = await setup.setupBillReminders(accountId, input);
      assert.deepEqual(first.saved, ["Rent — 3 days before due", "Rent — due today", "Electric bill — 3 days before due", "Electric bill — due today"]);
      await setup.setupBillReminders(accountId, input);
      assert.equal(await prisma.automation.count({ where: { accountId } }), 4);
      const cfg = await prisma.reminderConfig.findUniqueOrThrow({ where: { accountId } });
      assert.deepEqual([cfg.enabled, cfg.billRemindersEnabled], [false, false], "built-in reminders turned off");
      await assert.rejects(setup.setupBillReminders(accountId, { ...input, daysBefore: 0, onDue: false }), /when to remind/);
    });

    test("3 days before: rent goes to both tenants, electricity only to the one with an electric bill", async () => {
      await auto.runAutomationSweep(now, accountId);
      const runs = await prisma.automationRun.findMany({ where: { automation: { accountId } }, include: { automation: true } });
      const sent = runs.map((r) => `${r.automation.billType}:${r.tenantId === withElectric ? "Ana" : "Ben"}`).sort();
      assert.deepEqual(sent, ["electric:Ana", "rent:Ana", "rent:Ben"]);
      const notice = await prisma.notice.findFirst({ where: { title: { contains: "Electric bill reminder" } }, orderBy: { createdAt: "desc" } });
      assert.match(notice?.content ?? "", /₱650/, "the electricity amount, not the whole bill");
    });

    test("built-in itemized reminders stay off for this account", async () => {
      await billRem.runBillReminderSweep(new Date(dueIn3.getTime() - 8 * 3600_000));
      assert.equal(await prisma.billReminder.count({ where: { ledger: { tenantId: withElectric } } }), 0);
    });
  });
}
