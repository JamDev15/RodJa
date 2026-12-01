// Database-backed tests: household members' portal logins, reminder copies,
// and room channels.
//
//   TEST_DATABASE_URL=postgresql://... npm run test:integration

import { before, after, describe, test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test("household tests skipped (set TEST_DATABASE_URL)", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = url;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.RESEND_API_KEY;
  delete process.env.SEMAPHORE_API_KEY;
  run();
}

function run() {
  type Actor = import("@/lib/collections/actor").Actor;
  let prisma: typeof import("@/lib/prisma").prisma;
  let hh: typeof import("@/lib/household");
  let occ: typeof import("@/lib/operations/occupants");
  let ch: typeof import("@/lib/channels");
  const tag = `h${Date.now().toString(36)}`;
  let accountId: string, propertyId: string;
  const units: Record<string, string> = {};
  const tenants: Record<string, string> = {};
  let admin: Actor, otherAdmin: Actor;
  const base = String(Date.now()).slice(-6);
  const codes: Record<string, string> = {};
  const phone = (k: string) => `0917${base}${(codes[k] ??= String(Object.keys(codes).length).padStart(2, "0"))}`;

  before(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    hh = await import("@/lib/household");
    occ = await import("@/lib/operations/occupants");
    ch = await import("@/lib/channels");
    const plan = await prisma.plan.create({ data: { name: `HH ${tag}`, price: 499, maxUnits: 100, maxTenants: 100, maxProperties: 10, features: [] } });
    accountId = (await prisma.account.create({ data: { name: `HH ${tag}`, ownerName: "Owner", email: `hh.${tag}@example.test`, password: "x", planId: plan.id } })).id;
    const other = await prisma.account.create({ data: { name: `HH other ${tag}`, ownerName: "O", email: `hh-o.${tag}@example.test`, password: "x", planId: plan.id } });
    propertyId = (await prisma.property.create({ data: { accountId, name: "Jam Apt", address: "Cebu", type: "apartment" } })).id;
    for (const u of ["1", "2", "3"]) units[u] = (await prisma.unit.create({ data: { propertyId, unitNumber: u, rentAmount: 3000, status: "occupied" } })).id;
    for (const [k, u] of [["a", "1"], ["b", "2"]] as const) {
      tenants[k] = (await prisma.tenant.create({ data: { unitId: units[u], name: `Tenant ${k}`, phone: phone(`t${k}`), moveInDate: new Date("2026-10-01T00:00:00+08:00"), portalPin: "x" } })).id;
    }
    admin = { kind: "ADMIN", id: "owner", role: "LANDLORD", accountId };
    otherAdmin = { kind: "ADMIN", id: "other", role: "LANDLORD", accountId: other.id };
  });
  after(async () => {
    await prisma?.$disconnect();
  });

  let sisterId: string;

  describe("household portal logins", () => {
    test("owner turns on a member's login; phone must be their own and unused", async () => {
      sisterId = (await occ.addOccupant(admin, tenants.a, { name: "Sister A", relationship: "sister", phone: phone("s") })).id;
      await assert.rejects(hh.setPortalAccess(admin, sisterId, {}), /PIN/i, "first login needs a PIN");
      await assert.rejects(hh.setPortalAccess(admin, sisterId, { phone: phone("ta"), pin: "1234" }), /tenant's own number/i);
      await assert.rejects(hh.setPortalAccess(admin, sisterId, { phone: phone("tb"), pin: "1234" }), /already logs in/i);
      await assert.rejects(hh.setPortalAccess(admin, sisterId, { pin: "12" }), /4–12 digits/);
      await assert.rejects(hh.setPortalAccess(otherAdmin, sisterId, { pin: "123456" }), /not found/i, "other account");
      const r = await hh.setPortalAccess(admin, sisterId, { pin: "123456", email: "sister@example.test", notifyEmail: true, notifySms: true });
      assert.equal(r.portalEnabled, true);
      const row = await prisma.occupant.findUniqueOrThrow({ where: { id: sisterId } });
      assert.ok(row.portalPin?.startsWith("$2"), "PIN is stored hashed");
    });

    test("member logs in to the tenant's portal with their own phone and PIN", async () => {
      const ok = await hh.verifyMemberLogin(phone("s"), "123456");
      assert.equal(ok?.tenantId, tenants.a);
      assert.equal(await hh.verifyMemberLogin(phone("s"), "000000"), null, "wrong PIN");
      assert.equal(await hh.memberStillActive(sisterId, tenants.a), true);
      assert.equal(await hh.memberStillActive(sisterId, tenants.b), false, "bound to their own tenancy");
    });

    test("turning the login off or moving out ends it", async () => {
      await hh.disablePortalAccess(admin, sisterId);
      assert.equal(await hh.verifyMemberLogin(phone("s"), "123456"), null);
      assert.equal(await hh.memberStillActive(sisterId, tenants.a), false);
      await hh.setPortalAccess(admin, sisterId, { pin: "654321" });
      assert.ok(await hh.verifyMemberLogin(phone("s"), "654321"));
      const friend = await occ.addOccupant(admin, tenants.a, { name: "Friend A", phone: phone("f") });
      await hh.setPortalAccess(admin, friend.id, { pin: "111111", notifyEmail: false, notifySms: false });
      await occ.moveOutOccupant(admin, friend.id, "2026-12-01");
      assert.equal(await hh.verifyMemberLogin(phone("f"), "111111"), null);
    });

    test("reminder copies follow each member's choices", async () => {
      const cousin = await occ.addOccupant(admin, tenants.a, { name: "Cousin A", phone: phone("c") });
      await hh.setPortalAccess(admin, cousin.id, { pin: "222222", email: "cousin@example.test", notifyEmail: false, notifySms: false });
      const contacts = await hh.householdContacts(tenants.a);
      const sister = contacts.find((c) => c.name === "Sister A")!;
      assert.equal(sister.email, "sister@example.test");
      assert.equal(sister.phone, phone("s"));
      assert.ok(!contacts.some((c) => c.name === "Cousin A"), "opted out of both");
      assert.ok(!contacts.some((c) => c.name === "Friend A"), "moved out");
      const sent: string[] = [];
      const n = await hh.copyToHousehold(tenants.a, { accountId, tenantId: tenants.a, recipientType: "tenant", recipientName: "Tenant a", category: "reminder" }, {
        email: async (to, log) => { sent.push(`email:${to}:${log.recipientName}`); return true; },
        sms: async (p) => { sent.push(`sms:${p}`); return true; },
      });
      assert.equal(n, 2);
      assert.deepEqual(sent.sort(), [`email:sister@example.test:Sister A (household)`, `sms:${phone("s")}`].sort());
    });
  });

  describe("room channels", () => {
    test("one channel per occupied room, with that room's tenant", async () => {
      const r = await ch.createRoomChannels(admin, propertyId);
      assert.equal(r.created, 2, "room 3 is empty and skipped");
      const again = await ch.createRoomChannels(admin, propertyId);
      assert.equal(again.created, 0, "no duplicates");
      const room1 = await prisma.channel.findFirstOrThrow({ where: { unitId: units["1"] }, include: { members: true } });
      assert.deepEqual(room1.members.map((m) => m.tenantId), [tenants.a]);
      await assert.rejects(ch.setMembers(admin, room1.id, [tenants.b]), /room channel/i);
      await assert.rejects(ch.createRoomChannels(otherAdmin, propertyId), /not found/i);
    });

    test("members follow move-ins and move-outs", async () => {
      const room2 = await prisma.channel.findFirstOrThrow({ where: { unitId: units["2"] } });
      const newcomer = await prisma.tenant.create({ data: { unitId: units["2"], name: "Roommate B", phone: phone("rb"), moveInDate: new Date(), portalPin: "x" } });
      const tenantActor = (id: string): Actor => ({ kind: "TENANT", id, role: "TENANT", accountId, tenantId: id });
      assert.equal(await ch.tenantHasChannels(newcomer.id), true);
      await ch.channelDetail(tenantActor(newcomer.id), room2.id); // syncs on open
      await prisma.tenant.update({ where: { id: tenants.b }, data: { isActive: false } });
      await ch.listChannels(admin);
      const members = (await prisma.channelMember.findMany({ where: { channelId: room2.id } })).map((m) => m.tenantId);
      assert.deepEqual(members, [newcomer.id]);
      await assert.rejects(ch.channelDetail(tenantActor(tenants.b), room2.id), /not found/i, "moved-out tenant loses access");
    });

    test("a household member chats under their own name and deletes only their own messages", async () => {
      const room1 = await prisma.channel.findFirstOrThrow({ where: { unitId: units["1"] } });
      const tenantA: Actor = { kind: "TENANT", id: tenants.a, role: "TENANT", accountId, tenantId: tenants.a };
      const sisterActor: Actor = { ...tenantA, occupantId: sisterId } as Actor;
      const fromSister = await ch.postMessage(sisterActor, room1.id, { body: "I'll pay the water bill" });
      const fromTenant = await ch.postMessage(tenantA, room1.id, { body: "Thanks sis" });
      const msgs = (await ch.channelDetail(tenantA, room1.id)).messages;
      assert.equal(msgs.find((m) => m.id === fromSister.id)?.senderName, "Sister A");
      await assert.rejects(ch.deleteMessage(sisterActor, room1.id, fromTenant.id), /your own/i);
      await ch.deleteMessage(sisterActor, room1.id, fromSister.id);
    });
  });
}
