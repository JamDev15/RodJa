// Database-backed tests for channels (group chats).
//
//   TEST_DATABASE_URL=postgresql://... npm run test:integration

import { before, after, describe, test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test("channel tests skipped (set TEST_DATABASE_URL)", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = url;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.RESEND_API_KEY;
  run();
}

function run() {
  type Actor = import("@/lib/collections/actor").Actor;
  let prisma: typeof import("@/lib/prisma").prisma;
  let ch: typeof import("@/lib/channels");
  let files: typeof import("@/lib/collections/files");
  const tag = `c${Date.now().toString(36)}`;
  let accountId: string, otherAccountId: string;
  const tenants: Record<string, string> = {};
  let admin: Actor, otherAdmin: Actor, caretaker: Actor;
  const tenant = (k: string): Actor => ({ kind: "TENANT", id: tenants[k], role: "TENANT", accountId, tenantId: tenants[k] });
  const png = () => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array.from({ length: 32 }, () => Math.floor(Math.random() * 256))])], "p.png", { type: "image/png" });

  before(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    ch = await import("@/lib/channels");
    files = await import("@/lib/collections/files");
    const plan = await prisma.plan.create({ data: { name: `Ch ${tag}`, price: 499, maxUnits: 100, maxTenants: 100, maxProperties: 10, features: [] } });
    accountId = (await prisma.account.create({ data: { name: `Chat ${tag}`, ownerName: "Owner", email: `ch.${tag}@example.test`, password: "x", planId: plan.id } })).id;
    otherAccountId = (await prisma.account.create({ data: { name: `Other ${tag}`, ownerName: "Other", email: `ch-o.${tag}@example.test`, password: "x", planId: plan.id } })).id;
    const prop = await prisma.property.create({ data: { accountId, name: "Bldg A", address: "Cebu", type: "apartment" } });
    const otherProp = await prisma.property.create({ data: { accountId: otherAccountId, name: "Other", address: "X", type: "apartment" } });
    for (const [k, pid] of [["a", prop.id], ["b", prop.id], ["c", prop.id], ["x", otherProp.id]] as const) {
      const u = await prisma.unit.create({ data: { propertyId: pid, unitNumber: `R${k}`, rentAmount: 5000, status: "occupied" } });
      tenants[k] = (await prisma.tenant.create({ data: { unitId: u.id, name: `Tenant ${k}`, phone: `+63917${tag}${k}`.slice(0, 30), moveInDate: new Date("2026-10-01T00:00:00+08:00"), portalPin: "x" } })).id;
    }
    admin = { kind: "ADMIN", id: "owner-user", role: "LANDLORD", accountId };
    otherAdmin = { kind: "ADMIN", id: "other-user", role: "LANDLORD", accountId: otherAccountId };
    caretaker = { kind: "CARETAKER", id: "care", role: "CARETAKER", accountId };
  });
  after(async () => {
    await prisma?.$disconnect();
  });

  describe("schedule rules", () => {
    test("monthly, weekly and last-day rules land on the right Manila time", () => {
      const at = (s: string) => new Date(s);
      // 1st of the month at 8 AM Manila = 00:00 UTC
      assert.equal(ch.nextRunAfter({ frequency: "MONTHLY", dayOfMonth: 1, dayOfWeek: null, hour: 8 }, at("2026-12-02T03:00:00Z")).toISOString(), "2027-01-01T00:00:00.000Z");
      assert.equal(ch.nextRunAfter({ frequency: "MONTHLY", dayOfMonth: 1, dayOfWeek: null, hour: 8 }, at("2026-11-30T23:00:00Z")).toISOString(), "2026-12-01T00:00:00.000Z");
      // last day of February
      assert.equal(ch.nextRunAfter({ frequency: "MONTHLY", dayOfMonth: 31, dayOfWeek: null, hour: 18 }, at("2027-02-10T00:00:00Z")).toISOString(), "2027-02-28T10:00:00.000Z");
      // Every Monday 9 AM; 2026-12-02 is a Wednesday → Monday 2026-12-07 01:00 UTC
      assert.equal(ch.nextRunAfter({ frequency: "WEEKLY", dayOfWeek: 1, dayOfMonth: null, hour: 9 }, at("2026-12-02T03:00:00Z")).toISOString(), "2026-12-07T01:00:00.000Z");
      assert.throws(() => ch.parseScheduleRule({ frequency: "MONTHLY", dayOfMonth: 30, hour: 8 }), /day of the month/);
      assert.equal(ch.describeRule({ frequency: "MONTHLY", dayOfMonth: 1, dayOfWeek: null, hour: 8 }), "Every month on the 1st at 8:00 AM");
    });
  });

  describe("access", () => {
    let channelId: string;
    test("owner creates a channel; only this account's tenants can be added", async () => {
      const c = await ch.createChannel(admin, { name: "Building A", tenantIds: [tenants.a, tenants.b, tenants.x], photo: png() });
      channelId = c.id;
      const d = await ch.channelDetail(admin, c.id);
      assert.deepEqual(d.members.map((m) => m.tenantId).sort(), [tenants.a, tenants.b].sort(), "tenant from another account is dropped");
      await assert.rejects(ch.createChannel(tenant("a"), { name: "Mine" }), /access/i);
      await assert.rejects(ch.createChannel(caretaker, { name: "Care" }), /access/i);
    });

    test("tenants see only their channels; outsiders get not-found", async () => {
      assert.equal((await ch.listChannels(tenant("a"))).length, 1);
      assert.equal((await ch.listChannels(tenant("c"))).length, 0);
      await assert.rejects(ch.channelDetail(tenant("c"), channelId), /not found/i);
      await assert.rejects(ch.channelDetail(otherAdmin, channelId), /not found/i);
      await assert.rejects(ch.postMessage(tenant("c"), channelId, { body: "let me in" }), /not found/i);
    });

    test("group chat: everyone in it can post and read; unread counts", async () => {
      await ch.postMessage(admin, channelId, { body: "Welcome!" });
      await ch.postMessage(tenant("a"), channelId, { body: "Hi from A" });
      const forB = await ch.listChannels(tenant("b"));
      assert.equal(forB[0].unread, 2);
      const d = await ch.channelDetail(tenant("b"), channelId);
      assert.deepEqual(d.messages.map((m) => m.body), ["Welcome!", "Hi from A"]);
      assert.equal((await ch.listChannels(tenant("b")))[0].unread, 0, "opening marks read");
      assert.equal((await ch.listChannels(admin))[0].unread, 1, "the tenant's reply is unread for the office");
      await ch.channelDetail(admin, channelId);
      assert.equal((await ch.listChannels(admin))[0].unread, 0);
    });

    test("announcement-only channel refuses tenant posts", async () => {
      await ch.updateChannel(admin, channelId, { tenantsCanPost: false });
      await assert.rejects(ch.postMessage(tenant("a"), channelId, { body: "no" }), /only the office/i);
      await ch.updateChannel(admin, channelId, { tenantsCanPost: true });
    });

    test("tenants delete only their own messages; office deletes any", async () => {
      const mine = await ch.postMessage(tenant("a"), channelId, { body: "oops" });
      const office = await ch.postMessage(admin, channelId, { body: "office note" });
      await assert.rejects(ch.deleteMessage(tenant("b"), channelId, mine.id), /your own/i);
      await assert.rejects(ch.deleteMessage(tenant("a"), channelId, office.id), /your own/i);
      await ch.deleteMessage(tenant("a"), channelId, mine.id);
      await ch.deleteMessage(admin, channelId, office.id);
      const bodies = (await ch.channelDetail(admin, channelId)).messages.map((m) => m.body);
      assert.ok(!bodies.includes("oops") && !bodies.includes("office note"));
    });

    test("removed members lose access, including to files", async () => {
      const posted = await ch.postMessage(admin, channelId, { body: "photo", file: png() });
      const msg = await prisma.channelMessage.findUniqueOrThrow({ where: { id: posted.id } });
      const file = await prisma.storedFile.findUniqueOrThrow({ where: { id: msg.attachmentFileId! } });
      const photo = await prisma.storedFile.findUniqueOrThrow({ where: { id: (await prisma.channel.findUniqueOrThrow({ where: { id: channelId } })).photoFileId! } });
      assert.equal(await files.canReadFileAsync(tenant("b"), file), true);
      assert.equal(await files.canReadFileAsync(tenant("b"), photo), true);
      assert.equal(await files.canReadFileAsync(tenant("c"), file), false, "non-member");
      assert.equal(await files.canReadFileAsync(otherAdmin, file), false, "other account");
      await ch.setMembers(admin, channelId, [tenants.a]);
      assert.equal(await files.canReadFileAsync(tenant("b"), file), false);
      await assert.rejects(ch.channelDetail(tenant("b"), channelId), /not found/i);
    });

    test("scheduled posts stay hidden until their time; office can cancel", async () => {
      const soon = new Date(Date.now() + 3 * 3600_000);
      const s = await ch.postMessage(admin, channelId, { body: "later", sendAt: soon.toISOString() });
      assert.equal(s.scheduled, true);
      assert.ok(!(await ch.channelDetail(tenant("a"), channelId)).messages.some((m) => m.body === "later"));
      assert.equal((await ch.channelDetail(admin, channelId)).scheduled.length, 1);
      // Tenants can't schedule: sendAt is ignored for them.
      const t = await ch.postMessage(tenant("a"), channelId, { body: "now", sendAt: soon.toISOString() });
      assert.equal(t.scheduled, false);
      await ch.deleteMessage(admin, channelId, s.id);
      assert.equal((await ch.channelDetail(admin, channelId)).scheduled.length, 0);
    });

    test("automatic updates post once when due, even if checked twice", async () => {
      const sched = await ch.createSchedule(admin, channelId, { body: "Rent is due soon", frequency: "MONTHLY", dayOfMonth: 1, hour: 8 });
      // Pretend it was due an hour ago.
      const due = new Date(Date.now() - 3600_000);
      await prisma.channelSchedule.update({ where: { id: sched.id }, data: { nextRunAt: due } });
      const [p1, p2] = await Promise.all([ch.runDueSchedules({ channelId }), ch.runDueSchedules({ channelId })]);
      assert.equal(p1 + p2, 1);
      const autos = (await ch.channelDetail(tenant("a"), channelId)).messages.filter((m) => m.source === "AUTOMATIC");
      assert.equal(autos.length, 1);
      assert.equal(autos[0].sentAt.toISOString(), due.toISOString());
      const after = await prisma.channelSchedule.findUniqueOrThrow({ where: { id: sched.id } });
      assert.ok(after.nextRunAt > new Date(), "next run moved into the future");
      await assert.rejects(ch.createSchedule(tenant("a"), channelId, { body: "x", frequency: "WEEKLY", dayOfWeek: 1, hour: 8 }), /access/i);
    });

    test("archived channels disappear for tenants and refuse posts", async () => {
      await ch.updateChannel(admin, channelId, { archived: true });
      assert.equal((await ch.listChannels(tenant("a"))).length, 0);
      await assert.rejects(ch.postMessage(admin, channelId, { body: "x" }), /archived/i);
      await ch.updateChannel(admin, channelId, { archived: false });
    });
  });
}
