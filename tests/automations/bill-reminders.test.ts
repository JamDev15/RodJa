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
    withElectric = (await prisma.tenant.create({ data: { unitId: u1, name: "Ana", phone: phone(), moveInDate: new Date("2026-01-01"), createdAt: new Date("2026-01-01"), portalPin: "x", dueDay } })).id;
    rentOnly = (await prisma.tenant.create({ data: { unitId: u2, name: "Ben", phone: phone(), moveInDate: new Date("2026-01-01"), createdAt: new Date("2026-01-01"), portalPin: "x", dueDay } })).id;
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

    test("one reminder for all bills names each unpaid one, in the portal and only in the tenant's own room channel", async () => {
      const ch = await import("@/lib/channels");
      const ana = await prisma.tenant.findUniqueOrThrow({ where: { id: withElectric }, include: { unit: true } });
      const admin = { kind: "ADMIN" as const, id: accountId, role: "LANDLORD" as const, accountId };
      await ch.createRoomChannels(admin, ana.unit.propertyId);
      const group = await ch.createChannel(admin, { name: "Everyone", tenantIds: [withElectric, rentOnly] });
      await prisma.automation.create({ data: { accountId, name: "All", trigger: "before_due", offsetDays: 3, channels: ["in_app"], subject: "All bills", message: "Hi {{first_name}}, please pay {{amount_due}}.", billType: "all" } });
      await auto.runAutomationSweep(now, accountId);
      const notice = await prisma.notice.findFirstOrThrow({ where: { tenantId: withElectric, title: "All bills" } });
      assert.equal(notice.content, "Not yet paid: Rent ₱3,000, Electric bill ₱650.\n\nHi Ana, please pay ₱3,650.");
      const room = await prisma.channel.findFirstOrThrow({ where: { unitId: ana.unitId } });
      assert.ok(await prisma.channelMessage.findFirst({ where: { channelId: room.id, body: notice.content! } }));
      assert.equal(await prisma.channelMessage.count({ where: { channelId: group.id } }), 0, "never in a group channel");

      // The next tenant of the room can't read the earlier tenant's bills.
      await prisma.tenant.update({ where: { id: withElectric }, data: { isActive: false } });
      const next = await prisma.tenant.create({ data: { unitId: ana.unitId, name: "Next", phone: phone(), moveInDate: new Date(), portalPin: "x" } });
      const actor = { kind: "TENANT" as const, id: next.id, role: "TENANT" as const, accountId, tenantId: next.id };
      assert.deepEqual((await ch.channelDetail(actor, room.id)).messages, []);
      assert.equal((await ch.listChannels(actor))[0].lastMessage, null);
      assert.ok((await ch.channelDetail(admin, room.id)).messages.length > 0, "the office still sees everything");
      // Two tenants sharing a room: bills aren't posted where the other can read them.
      await prisma.tenant.create({ data: { unitId: ana.unitId, name: "Roommate", phone: phone(), moveInDate: new Date(), portalPin: "x" } });
      assert.equal(await ch.postBillToRoomChannel(next.id, "private"), false);
    });

    test("built-in reminders list the unpaid bills, skip paid months and never assume old rent", async () => {
      const { runReminderSweep } = await import("@/lib/reminders");
      const u = await prisma.unit.findFirstOrThrow({ where: { property: { accountId }, unitNumber: "2" } });
      const mk = async (name: string, createdAt: Date) => (await prisma.tenant.create({ data: { unitId: u.id, name, phone: phone(), moveInDate: new Date("2026-01-01"), createdAt, portalPin: "x", dueDay } })).id;
      const old = new Date("2026-01-01");
      const [owes, paid, justAdded] = [await mk("Owes", old), await mk("Paid", old), await mk("Just added", now)];
      await prisma.monthlyLedger.create({ data: { tenantId: owes, month: dueMonth, rentAmount: 4000, rentPaid: true, electricAmount: 500, waterAmount: 80 } });
      await prisma.monthlyLedger.create({ data: { tenantId: paid, month: dueMonth, rentAmount: 4000, rentPaid: true } });
      await prisma.reminderConfig.update({ where: { accountId }, data: { enabled: true, inAppEnabled: true, emailEnabled: false, smsEnabled: false, daysBefore: [3], daysAfter: [] } });
      await runReminderSweep(now);
      const note = await prisma.notice.findFirstOrThrow({ where: { tenantId: owes } });
      assert.equal(note.title, "Upcoming bills due");
      assert.match(note.content!, /unpaid bills of ₱580 \(Electricity ₱500(\.00)?, Water ₱80(\.00)?\)/);
      assert.equal(await prisma.notice.count({ where: { tenantId: { in: [paid, justAdded] } } }), 0);
      await prisma.reminderConfig.update({ where: { accountId }, data: { enabled: false } });
    });

    test("changing quick setup retires duplicate and obsolete schedules while preserving other rules", async () => {
      const input = { bills: ["rent"] as const, daysBefore: 5, onDue: false, daysAfter: 4, channels: ["in_app" as const], alsoOwner: false, tenantIds: null, turnOffBuiltIn: false };
      const custom = await prisma.automation.create({ data: { accountId, name: "Rent — personal follow-up", trigger: "before_due", offsetDays: 2, channels: ["in_app"], subject: "Custom", message: "Custom", billType: "rent", isActive: true } });
      const duplicate = await prisma.automation.create({ data: { accountId, name: "Rent — 3 days before due", trigger: "before_due", offsetDays: 3, channels: ["in_app"], subject: "Old", message: "Old", billType: "rent", isActive: true } });
      const oldIds = (await prisma.automation.findMany({ where: { accountId, billType: "rent", name: { in: ["Rent — 3 days before due", "Rent — due today"] } }, select: { id: true } })).map((r) => r.id);
      await setup.setupBillReminders(accountId, { ...input, bills: [...input.bills] });
      await setup.setupBillReminders(accountId, { ...input, bills: [...input.bills] });
      const activeRent = await prisma.automation.findMany({ where: { accountId, billType: "rent", isActive: true }, select: { name: true } });
      assert.deepEqual(activeRent.map((r) => r.name).sort(), ["Rent — 5 days before due", "Rent — every 4 days overdue until paid", custom.name].sort());
      assert.equal(await prisma.automation.count({ where: { id: { in: oldIds } } }), oldIds.length, "history preserved");
      assert.equal((await prisma.automation.findUniqueOrThrow({ where: { id: duplicate.id } })).isActive, false);
      assert.equal(await prisma.automation.count({ where: { accountId, billType: "electric", isActive: true } }), 2, "unselected bills are unchanged");
      await setup.setupBillReminders(accountId, { ...input, bills: [...input.bills], daysBefore: 0, onDue: true, daysAfter: 0 });
      assert.deepEqual((await prisma.automation.findMany({ where: { accountId, billType: "rent", isActive: true }, select: { name: true } })).map((r) => r.name).sort(), ["Rent — due today", custom.name].sort());
    });

    test("built-in itemized reminders stay off for this account", async () => {
      await billRem.runBillReminderSweep(new Date(dueIn3.getTime() - 8 * 3600_000));
      assert.equal(await prisma.billReminder.count({ where: { ledger: { tenantId: withElectric } } }), 0);
    });
  });
}
