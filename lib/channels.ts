// Channels: group chats between the office and a chosen group of tenants.
//
// Who sees what (checked here, on every call):
//  - Owner and staff (ADMIN) see every channel in their account and can
//    create, edit, archive, add/remove tenants, post, schedule and delete.
//  - A tenant sees only channels they're a member of, and can post when the
//    channel allows it. They can delete only their own messages.
//  - Caretakers have no access.
//
// Scheduled posts are ordinary messages with a future sentAt: nothing shows
// until that time passes. Automatic updates (ChannelSchedule) post the same
// text every week or month; they're caught up whenever a channel is opened
// and by the daily cron, so no extra background worker is needed.

import { prisma } from "@/lib/prisma";
import { requireAdmin, type Actor } from "@/lib/collections/actor";
import { forbidden, invalid, notFound } from "@/lib/collections/errors";
import { readUpload, storeFile } from "@/lib/collections/files";
import { APP_URL, button, emailLayout, escapeHtml, sendEmail } from "@/lib/email";
import { actorName, optionalText, requireText } from "@/lib/operations/common";
import { householdContacts } from "@/lib/household";

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000; // Manila has no daylight saving
export const MAX_MESSAGE_CHARS = 4000;
const PAGE = 200;

// ─── Time helpers (Manila wall clock) ───────────────────────────────────────

function manilaParts(d: Date) {
  const m = new Date(d.getTime() + MANILA_OFFSET_MS);
  return { y: m.getUTCFullYear(), mo: m.getUTCMonth(), d: m.getUTCDate(), dow: m.getUTCDay(), h: m.getUTCHours() };
}

function fromManila(y: number, mo: number, d: number, h: number): Date {
  return new Date(Date.UTC(y, mo, d, h) - MANILA_OFFSET_MS);
}

export interface ScheduleRule {
  frequency: "WEEKLY" | "MONTHLY";
  dayOfWeek: number | null;
  dayOfMonth: number | null;
  hour: number;
}

/** The first time after `after` that the rule fires. dayOfMonth 31 means the last day of the month. */
export function nextRunAfter(rule: ScheduleRule, after: Date): Date {
  const p = manilaParts(after);
  if (rule.frequency === "WEEKLY") {
    for (let i = 0; i <= 7; i++) {
      const c = fromManila(p.y, p.mo, p.d + i, rule.hour);
      if (manilaParts(c).dow === rule.dayOfWeek && c > after) return c;
    }
    return fromManila(p.y, p.mo, p.d + 7, rule.hour);
  }
  for (let i = 0; i <= 2; i++) {
    const lastDay = new Date(Date.UTC(p.y, p.mo + i + 1, 0)).getUTCDate();
    const day = rule.dayOfMonth === 31 ? lastDay : Math.min(rule.dayOfMonth ?? 1, lastDay);
    const c = fromManila(p.y, p.mo + i, day, rule.hour);
    if (c > after) return c;
  }
  return fromManila(p.y, p.mo + 3, 1, rule.hour);
}

export function parseScheduleRule(input: { frequency?: unknown; dayOfWeek?: unknown; dayOfMonth?: unknown; hour?: unknown }): ScheduleRule {
  const frequency = input.frequency === "WEEKLY" ? "WEEKLY" : input.frequency === "MONTHLY" ? "MONTHLY" : null;
  if (!frequency) throw invalid("Choose weekly or monthly");
  const hour = Number(input.hour);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw invalid("Choose a time");
  if (frequency === "WEEKLY") {
    const dow = Number(input.dayOfWeek);
    if (!Number.isInteger(dow) || dow < 0 || dow > 6) throw invalid("Choose a day of the week");
    return { frequency, dayOfWeek: dow, dayOfMonth: null, hour };
  }
  const dom = Number(input.dayOfMonth);
  if (!Number.isInteger(dom) || !((dom >= 1 && dom <= 28) || dom === 31)) throw invalid("Choose a day of the month (1–28, or last day)");
  return { frequency, dayOfWeek: null, dayOfMonth: dom, hour };
}

/** "Every Monday at 9:00 AM" / "Every month on the 1st at 8:00 AM". */
export function describeRule(r: ScheduleRule): string {
  const h = r.hour % 12 === 0 ? 12 : r.hour % 12;
  const time = `${h}:00 ${r.hour < 12 ? "AM" : "PM"}`;
  if (r.frequency === "WEEKLY") {
    const day = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][r.dayOfWeek ?? 0];
    return `Every ${day} at ${time}`;
  }
  if (r.dayOfMonth === 31) return `Every month on the last day at ${time}`;
  const n = r.dayOfMonth ?? 1;
  const suffix = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th";
  return `Every month on the ${n}${suffix} at ${time}`;
}

/** Who "I" am in a chat: the tenant, or the household member signed in for them. */
export function senderIdOf(actor: Actor): string {
  return actor.kind === "TENANT" ? actor.occupantId ?? actor.tenantId : actor.id;
}

// ─── Access ─────────────────────────────────────────────────────────────────

/** Channels switched off in Settings › Features: no access for anyone in the account. */
export async function requireChannelsOn(actor: Actor): Promise<void> {
  const { disabledFeatures } = await import("@/lib/features");
  if ((await disabledFeatures(actor.accountId)).has("channels")) throw forbidden("Group chats are turned off for this account");
}

async function loadChannel(actor: Actor | null, channelId: string) {
  if (!actor || (actor.kind !== "ADMIN" && actor.kind !== "TENANT")) throw forbidden();
  const channel = await prisma.channel.findFirst({ where: { id: channelId, accountId: actor.accountId } });
  if (!channel) throw notFound("Channel not found");
  if (channel.unitId) await syncRoomChannels({ channelId }).catch((e) => console.error("[channels] room sync", e));
  if (actor.kind === "TENANT") {
    const member = await prisma.channelMember.findUnique({ where: { channelId_tenantId: { channelId, tenantId: actor.tenantId } } });
    // Same answer as "doesn't exist", so tenants can't probe other channels.
    if (!member) throw notFound("Channel not found");
    return { channel, member };
  }
  return { channel, member: null };
}

/**
 * A room channel carries the room's bills, so a tenant sees only what was
 * posted since they joined it, never the previous tenant's messages.
 */
function sinceJoined(channel: { unitId: string | null }, member: { addedAt: Date } | null): { gte?: Date } {
  return channel.unitId && member ? { gte: member.addedAt } : {};
}

/** Tenants of this account among the given ids (others are silently dropped). */
async function accountTenantIds(accountId: string, ids: unknown): Promise<string[]> {
  const list = Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [];
  if (list.length === 0) return [];
  const rows = await prisma.tenant.findMany({
    where: { id: { in: [...new Set(list)] }, unit: { property: { accountId } } },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

/** Can this user (by id) read a channel photo or attachment file? Used by /api/files. */
export async function tenantCanReadChannelFile(tenantId: string, accountId: string, fileId: string, purpose: string): Promise<boolean> {
  const memberOf = { accountId, members: { some: { tenantId } } };
  if (purpose === "CHANNEL_PHOTO") {
    return !!(await prisma.channel.findFirst({ where: { photoFileId: fileId, ...memberOf }, select: { id: true } }));
  }
  if (purpose === "CHANNEL_ATTACHMENT") {
    const found = await prisma.channelMessage.findMany({
      where: { attachmentFileId: fileId, deletedAt: null, sentAt: { lte: new Date() }, channel: memberOf },
      select: { sentAt: true, channel: { select: { unitId: true, members: { where: { tenantId }, select: { addedAt: true } } } } },
    });
    return found.some((m) => m.sentAt >= (sinceJoined(m.channel, m.channel.members[0] ?? null).gte ?? new Date(0)));
  }
  return false;
}

// ─── Lists ──────────────────────────────────────────────────────────────────

export interface ChannelListItem {
  id: string;
  name: string;
  description: string | null;
  photoFileId: string | null;
  archived: boolean;
  memberCount: number;
  lastMessage: { body: string; senderName: string; sentAt: Date } | null;
  unread: number;
}

async function lastMessages(channelIds: string[], now: Date) {
  if (channelIds.length === 0) return new Map<string, { body: string; senderName: string; sentAt: Date }>();
  const rows = await prisma.channelMessage.findMany({
    where: { channelId: { in: channelIds }, deletedAt: null, sentAt: { lte: now } },
    orderBy: { sentAt: "desc" },
    distinct: ["channelId"],
    select: { channelId: true, body: true, senderName: true, sentAt: true },
  });
  return new Map(rows.map((r) => [r.channelId, r]));
}

export async function listChannels(actor: Actor | null): Promise<ChannelListItem[]> {
  if (!actor) throw forbidden();
  const now = new Date();
  await syncRoomChannels({ accountId: actor.accountId }).catch((e) => console.error("[channels] room sync", e));
  await runDueSchedules({ accountId: actor.accountId }).catch((e) => console.error("[channels] schedules", e));
  // Emails for scheduled posts that just became due (best effort).
  await sendDueNotifications({ accountId: actor.accountId }).catch((e) => console.error("[channels] email", e));

  if (actor.kind === "TENANT") {
    const memberships = await prisma.channelMember.findMany({
      where: { tenantId: actor.tenantId, channel: { accountId: actor.accountId, archivedAt: null } },
      include: { channel: { include: { _count: { select: { members: true } } } } },
    });
    const last = await lastMessages(memberships.map((m) => m.channelId), now);
    const items = await Promise.all(
      memberships.map(async (m) => ({
        id: m.channel.id,
        name: m.channel.name,
        description: m.channel.description,
        photoFileId: m.channel.photoFileId,
        archived: false,
        memberCount: m.channel._count.members,
        lastMessage: [last.get(m.channelId)].find((x) => x && x.sentAt >= (sinceJoined(m.channel, m).gte ?? new Date(0))) ?? null,
        unread: await prisma.channelMessage.count({
          where: {
            channelId: m.channelId,
            deletedAt: null,
            sentAt: { lte: now, ...sinceJoined(m.channel, m), ...(m.lastReadAt ? { gt: m.lastReadAt } : {}) },
            NOT: { senderRole: "TENANT", senderId: senderIdOf(actor) },
          },
        }),
      }))
    );
    return items.sort((a, b) => (b.lastMessage?.sentAt.getTime() ?? 0) - (a.lastMessage?.sentAt.getTime() ?? 0));
  }

  requireAdmin(actor);
  const channels = await prisma.channel.findMany({
    where: { accountId: actor.accountId },
    include: { _count: { select: { members: true } } },
    orderBy: [{ archivedAt: { sort: "asc", nulls: "first" } }, { lastMessageAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
  });
  const last = await lastMessages(channels.map((c) => c.id), now);
  return Promise.all(
    channels.map(async (c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      photoFileId: c.photoFileId,
      archived: !!c.archivedAt,
      memberCount: c._count.members,
      lastMessage: last.get(c.id) ?? null,
      unread: await prisma.channelMessage.count({
        where: { channelId: c.id, deletedAt: null, senderRole: "TENANT", sentAt: { lte: now, ...(c.adminReadAt ? { gt: c.adminReadAt } : {}) } },
      }),
    }))
  );
}

/** Unread channel messages, for the menu badge. Never throws. */
export async function channelUnreadCount(actor: Actor | null): Promise<number> {
  try {
    if (!actor || (actor.kind !== "ADMIN" && actor.kind !== "TENANT")) return 0;
    const list = await listChannels(actor);
    return list.reduce((n, c) => n + c.unread, 0);
  } catch {
    return 0;
  }
}

/** Does this tenant belong to any active channel? (Shows "Chat" in the portal menu.) Never throws. */
export async function tenantHasChannels(tenantId: string): Promise<boolean> {
  try {
    if (await prisma.channelMember.findFirst({ where: { tenantId, channel: { archivedAt: null } }, select: { id: true } })) return true;
    // A room channel they haven't been synced into yet (e.g. just moved in).
    const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { unitId: true, isActive: true } });
    return !!t?.isActive && !!(await prisma.channel.findFirst({ where: { unitId: t.unitId, archivedAt: null }, select: { id: true } }));
  } catch {
    return false;
  }
}

// ─── One channel ────────────────────────────────────────────────────────────

/** Everything the chat screen needs. Marks the channel read for the viewer. */
export async function channelDetail(actor: Actor | null, channelId: string, opts: { markRead?: boolean } = {}) {
  const { channel, member } = await loadChannel(actor, channelId);
  await runDueSchedules({ channelId }).catch((e) => console.error("[channels] schedules", e));
  const now = new Date();
  const isAdmin = actor!.kind === "ADMIN";

  const recent = await prisma.channelMessage.findMany({
    where: { channelId, deletedAt: null, sentAt: { lte: now, ...sinceJoined(channel, member) } },
    orderBy: { sentAt: "desc" },
    take: PAGE,
  });
  const messages = recent.reverse().map((m) => ({
    id: m.id,
    senderRole: m.senderRole,
    senderId: m.senderId,
    senderName: m.senderName,
    body: m.body,
    attachmentFileId: m.attachmentFileId,
    source: m.source,
    sentAt: m.sentAt,
  }));

  const members = await prisma.channelMember.findMany({
    where: { channelId },
    include: { tenant: { select: { id: true, name: true, unit: { select: { unitNumber: true, property: { select: { name: true } } } } } } },
    orderBy: { addedAt: "asc" },
  });

  const scheduled = isAdmin
    ? await prisma.channelMessage.findMany({ where: { channelId, deletedAt: null, sentAt: { gt: now } }, orderBy: { sentAt: "asc" } })
    : [];
  const schedules = isAdmin ? await prisma.channelSchedule.findMany({ where: { channelId }, orderBy: { createdAt: "asc" } }) : [];

  if (opts.markRead !== false) {
    if (actor!.kind === "TENANT") {
      await prisma.channelMember.update({ where: { channelId_tenantId: { channelId, tenantId: actor!.tenantId } }, data: { lastReadAt: now } });
    } else {
      await prisma.channel.update({ where: { id: channelId }, data: { adminReadAt: now } });
    }
  }

  return {
    channel: {
      id: channel.id,
      name: channel.name,
      description: channel.description,
      photoFileId: channel.photoFileId,
      tenantsCanPost: channel.tenantsCanPost,
      archived: !!channel.archivedAt,
      roomChannel: !!channel.unitId,
    },
    canPost: isAdmin ? !channel.archivedAt : channel.tenantsCanPost && !channel.archivedAt,
    messages,
    members: members.map((m) => ({
      tenantId: m.tenant.id,
      name: m.tenant.name,
      room: m.tenant.unit.unitNumber,
      propertyName: m.tenant.unit.property.name,
    })),
    scheduled: scheduled.map((m) => ({ id: m.id, body: m.body, sentAt: m.sentAt, emailMembers: m.emailMembers, attachmentFileId: m.attachmentFileId })),
    schedules: schedules.map((s) => ({
      id: s.id,
      body: s.body,
      rule: describeRule({ frequency: s.frequency as ScheduleRule["frequency"], dayOfWeek: s.dayOfWeek, dayOfMonth: s.dayOfMonth, hour: s.hour }),
      nextRunAt: s.nextRunAt,
      active: s.active,
      emailMembers: s.emailMembers,
    })),
  };
}

/** Messages newer than `after` (for polling while the chat is open). */
export async function messagesSince(actor: Actor | null, channelId: string, after: Date) {
  const { channel, member } = await loadChannel(actor, channelId);
  await runDueSchedules({ channelId }).catch(() => undefined);
  const now = new Date();
  const joined = sinceJoined(channel, member).gte;
  const rows = await prisma.channelMessage.findMany({
    where: { channelId, deletedAt: null, sentAt: { gt: after, lte: now, ...(joined ? { gte: joined } : {}) } },
    orderBy: { sentAt: "asc" },
    take: PAGE,
  });
  if (actor!.kind === "TENANT") {
    await prisma.channelMember.update({ where: { channelId_tenantId: { channelId, tenantId: actor!.tenantId } }, data: { lastReadAt: now } });
  } else {
    await prisma.channel.update({ where: { id: channelId }, data: { adminReadAt: now } });
  }
  return rows.map((m) => ({
    id: m.id, senderRole: m.senderRole, senderId: m.senderId, senderName: m.senderName, body: m.body,
    attachmentFileId: m.attachmentFileId, source: m.source, sentAt: m.sentAt,
  }));
}

// ─── Owner: create and manage ───────────────────────────────────────────────

async function storePhoto(actor: Actor, file: File | null | undefined): Promise<string | null> {
  if (!file) return null;
  const upload = await readUpload(file);
  if (!upload.kind.mime.startsWith("image/")) throw invalid("The channel photo must be an image (JPG or PNG)");
  const stored = await storeFile({ actor, accountId: actor.accountId, propertyId: null, tenantId: null, purpose: "CHANNEL_PHOTO", file }, upload);
  return stored.id;
}

export async function createChannel(
  actor: Actor | null,
  input: { name?: unknown; description?: unknown; tenantsCanPost?: unknown; tenantIds?: unknown; photo?: File | null }
) {
  requireAdmin(actor);
  const name = requireText(input.name, "Channel name", 80);
  const description = optionalText(input.description, 300);
  const tenantIds = await accountTenantIds(actor.accountId, input.tenantIds);
  const photoFileId = await storePhoto(actor, input.photo);
  return prisma.channel.create({
    data: {
      accountId: actor.accountId,
      name,
      description,
      photoFileId,
      tenantsCanPost: input.tenantsCanPost !== false && input.tenantsCanPost !== "false",
      createdById: actor.id,
      members: { create: tenantIds.map((tenantId) => ({ tenantId })) },
    },
    select: { id: true },
  });
}

export async function updateChannel(
  actor: Actor | null,
  channelId: string,
  input: { name?: unknown; description?: unknown; tenantsCanPost?: unknown; archived?: unknown; photo?: File | null; removePhoto?: unknown }
) {
  requireAdmin(actor);
  await loadChannel(actor, channelId);
  const data: Record<string, unknown> = {};
  if (input.name !== undefined) data.name = requireText(input.name, "Channel name", 80);
  if (input.description !== undefined) data.description = optionalText(input.description, 300);
  if (input.tenantsCanPost !== undefined) data.tenantsCanPost = input.tenantsCanPost === true || input.tenantsCanPost === "true";
  if (input.archived !== undefined) data.archivedAt = input.archived === true || input.archived === "true" ? new Date() : null;
  if (input.photo) data.photoFileId = await storePhoto(actor, input.photo);
  else if (input.removePhoto === true || input.removePhoto === "true") data.photoFileId = null;
  return prisma.channel.update({ where: { id: channelId }, data, select: { id: true } });
}

/** Replace the member list with exactly these tenants. */
export async function setMembers(actor: Actor | null, channelId: string, tenantIdsInput: unknown) {
  requireAdmin(actor);
  const { channel } = await loadChannel(actor, channelId);
  if (channel.unitId) throw invalid("This is a room channel: its members follow whoever lives in the room.");
  const tenantIds = await accountTenantIds(actor.accountId, tenantIdsInput);
  await prisma.$transaction([
    prisma.channelMember.deleteMany({ where: { channelId, tenantId: { notIn: tenantIds } } }),
    prisma.channelMember.createMany({ data: tenantIds.map((tenantId) => ({ channelId, tenantId })), skipDuplicates: true }),
  ]);
  return { members: tenantIds.length };
}

/** Deletes a channel and its messages for everyone. */
export async function deleteChannel(actor: Actor | null, channelId: string) {
  requireAdmin(actor);
  await loadChannel(actor, channelId);
  await prisma.channel.delete({ where: { id: channelId } });
  return { deleted: true };
}

// ─── Room channels ──────────────────────────────────────────────────────────

/**
 * One channel per room of a property, each with that room's current
 * tenant(s). Household members with a portal login see it through the
 * tenant. Rooms that already have a channel are skipped. Office only.
 */
export async function createRoomChannels(actor: Actor | null, propertyIdRaw: unknown, opts: { includeEmpty?: unknown } = {}) {
  requireAdmin(actor);
  const propertyId = typeof propertyIdRaw === "string" ? propertyIdRaw : "";
  const property = await prisma.property.findFirst({
    where: { id: propertyId, accountId: actor.accountId },
    include: { units: { where: { removedAt: null }, include: { tenants: { where: { isActive: true }, select: { id: true } } }, orderBy: { unitNumber: "asc" } } },
  });
  if (!property) throw notFound("Property not found");
  const existing = new Set(
    (await prisma.channel.findMany({ where: { unitId: { in: property.units.map((u) => u.id) } }, select: { unitId: true } })).map((c) => c.unitId)
  );
  const includeEmpty = opts.includeEmpty === true || opts.includeEmpty === "true";
  let created = 0;
  for (const u of property.units) {
    if (existing.has(u.id)) continue;
    if (!includeEmpty && u.tenants.length === 0) continue;
    await prisma.channel.create({
      data: {
        accountId: actor.accountId,
        unitId: u.id,
        name: `${property.name} – Room ${u.unitNumber}`.slice(0, 80),
        description: `Room ${u.unitNumber}: bills, reminders and updates for everyone in the room`,
        createdById: actor.id,
        members: { create: u.tenants.map((t) => ({ tenantId: t.id })) },
      },
    });
    created++;
  }
  return { created, skipped: property.units.length - created };
}

/**
 * Keeps room channels' members equal to whoever currently lives in the room
 * (active tenants of that unit). Cheap enough to run on every list/open.
 */
export async function syncRoomChannels(where: { accountId?: string; channelId?: string }): Promise<void> {
  const channels = await prisma.channel.findMany({
    where: { unitId: { not: null }, archivedAt: null, ...(where.accountId ? { accountId: where.accountId } : {}), ...(where.channelId ? { id: where.channelId } : {}) },
    select: { id: true, unitId: true, members: { select: { tenantId: true } } },
  });
  for (const c of channels) {
    const residents = (await prisma.tenant.findMany({ where: { unitId: c.unitId!, isActive: true }, select: { id: true } })).map((t) => t.id);
    const current = new Set(c.members.map((m) => m.tenantId));
    const want = new Set(residents);
    const add = residents.filter((id) => !current.has(id));
    const remove = [...current].filter((id) => !want.has(id));
    if (add.length) await prisma.channelMember.createMany({ data: add.map((tenantId) => ({ channelId: c.id, tenantId })), skipDuplicates: true });
    if (remove.length) await prisma.channelMember.deleteMany({ where: { channelId: c.id, tenantId: { in: remove } } });
  }
}

// ─── Posting ────────────────────────────────────────────────────────────────

export async function postMessage(
  actor: Actor | null,
  channelId: string,
  input: { body?: unknown; file?: File | null; sendAt?: unknown; emailMembers?: unknown }
) {
  const { channel } = await loadChannel(actor, channelId);
  const a = actor!;
  if (channel.archivedAt) throw invalid("This group chat is archived");
  if (a.kind === "TENANT" && !channel.tenantsCanPost) throw forbidden("Only the office can post in this channel");

  const body = requireText(input.body, "Message", MAX_MESSAGE_CHARS);
  const now = new Date();
  let sentAt = now;
  if (a.kind === "ADMIN" && input.sendAt != null && input.sendAt !== "") {
    const at = new Date(String(input.sendAt));
    if (Number.isNaN(at.getTime())) throw invalid("Choose a valid date and time");
    if (at.getTime() > now.getTime() + 60_000) {
      if (at.getTime() > now.getTime() + 366 * 24 * 3600_000) throw invalid("You can schedule up to a year ahead");
      sentAt = at;
    }
  }

  let attachmentFileId: string | null = null;
  if (input.file) {
    const upload = await readUpload(input.file);
    const stored = await storeFile(
      { actor: a, accountId: a.accountId, propertyId: null, tenantId: a.kind === "TENANT" ? a.tenantId : null, purpose: "CHANNEL_ATTACHMENT", file: input.file },
      upload
    );
    attachmentFileId = stored.id;
  }

  const msg = await prisma.channelMessage.create({
    data: {
      channelId,
      senderRole: a.kind === "TENANT" ? "TENANT" : "ADMIN",
      senderId: senderIdOf(a),
      senderName: await actorName(a),
      body,
      attachmentFileId,
      source: sentAt > now ? "SCHEDULED" : "MANUAL",
      sentAt,
      emailMembers: a.kind === "ADMIN" && (input.emailMembers === true || input.emailMembers === "true"),
    },
  });
  if (sentAt <= now) {
    await prisma.channel.update({ where: { id: channelId }, data: { lastMessageAt: now, ...(a.kind === "ADMIN" ? { adminReadAt: now } : {}) } });
    if (msg.emailMembers) await sendDueNotifications({ messageId: msg.id }).catch((e) => console.error("[channels] email", e));
  }
  return { id: msg.id, scheduled: sentAt > now, sentAt };
}

/**
 * Posts a bill reminder in the tenant's own room channel, if there is one.
 * Skipped when another tenant shares the room (bills are private to each
 * tenant) and never posted in group channels. Returns whether it was posted.
 */
export async function postBillToRoomChannel(tenantId: string, body: string): Promise<boolean> {
  try {
    const tenant = await prisma.tenant.findFirst({ where: { id: tenantId, isActive: true, deletedAt: null }, select: { unitId: true, unit: { select: { property: { select: { accountId: true, account: { select: { name: true, ownerName: true } } } } } } } });
    if (!tenant) return false;
    const { accountId, account } = tenant.unit.property;
    const channel = await prisma.channel.findFirst({ where: { unitId: tenant.unitId, accountId, archivedAt: null }, select: { id: true, createdById: true } });
    if (!channel) return false;
    const { disabledFeatures } = await import("@/lib/features");
    if ((await disabledFeatures(accountId)).has("channels")) return false;
    await syncRoomChannels({ channelId: channel.id });
    const members = await prisma.channelMember.findMany({ where: { channelId: channel.id }, select: { tenantId: true } });
    if (members.length !== 1 || members[0].tenantId !== tenantId) return false;
    const now = new Date();
    await prisma.channelMessage.create({
      data: { channelId: channel.id, senderRole: "ADMIN", senderId: channel.createdById, senderName: account.name || account.ownerName, body: body.slice(0, MAX_MESSAGE_CHARS), source: "AUTOMATIC", sentAt: now },
    });
    await prisma.channel.update({ where: { id: channel.id }, data: { lastMessageAt: now } });
    return true;
  } catch (err) {
    console.error("[channels] bill reminder not posted", err);
    return false;
  }
}

/** Office: delete any message (or cancel a scheduled one). Tenant: only their own. */
export async function deleteMessage(actor: Actor | null, channelId: string, messageId: string) {
  await loadChannel(actor, channelId);
  const m = await prisma.channelMessage.findFirst({ where: { id: messageId, channelId, deletedAt: null } });
  if (!m) throw notFound("Message not found");
  if (actor!.kind === "TENANT" && !(m.senderRole === "TENANT" && m.senderId === senderIdOf(actor!))) throw forbidden("You can only delete your own messages");
  await prisma.channelMessage.update({ where: { id: m.id }, data: { deletedAt: new Date() } });
  return { deleted: true };
}

// ─── Automatic updates ──────────────────────────────────────────────────────

export async function createSchedule(
  actor: Actor | null,
  channelId: string,
  input: { body?: unknown; frequency?: unknown; dayOfWeek?: unknown; dayOfMonth?: unknown; hour?: unknown; emailMembers?: unknown }
) {
  requireAdmin(actor);
  await loadChannel(actor, channelId);
  const body = requireText(input.body, "Message", MAX_MESSAGE_CHARS);
  const rule = parseScheduleRule(input);
  return prisma.channelSchedule.create({
    data: {
      channelId,
      body,
      ...rule,
      emailMembers: input.emailMembers === true || input.emailMembers === "true",
      nextRunAt: nextRunAfter(rule, new Date()),
      createdById: actor.id,
    },
    select: { id: true, nextRunAt: true },
  });
}

export async function updateSchedule(actor: Actor | null, channelId: string, scheduleId: string, input: { active?: unknown }) {
  requireAdmin(actor);
  await loadChannel(actor, channelId);
  const s = await prisma.channelSchedule.findFirst({ where: { id: scheduleId, channelId } });
  if (!s) throw notFound("Automatic update not found");
  const active = input.active === true || input.active === "true";
  const rule = { frequency: s.frequency as ScheduleRule["frequency"], dayOfWeek: s.dayOfWeek, dayOfMonth: s.dayOfMonth, hour: s.hour };
  return prisma.channelSchedule.update({
    where: { id: s.id },
    // Turning it back on starts from the next run, not every one missed while off.
    data: { active, ...(active && !s.active ? { nextRunAt: nextRunAfter(rule, new Date()) } : {}) },
    select: { id: true, active: true },
  });
}

export async function deleteSchedule(actor: Actor | null, channelId: string, scheduleId: string) {
  requireAdmin(actor);
  await loadChannel(actor, channelId);
  await prisma.channelSchedule.deleteMany({ where: { id: scheduleId, channelId } });
  return { deleted: true };
}

/**
 * Posts automatic updates that are due. If several runs were missed, only
 * the latest is posted, so tenants don't get a burst of repeats. Safe to call
 * concurrently: each run is claimed by moving nextRunAt first.
 */
export async function runDueSchedules(where: { accountId?: string; channelId?: string } = {}): Promise<number> {
  const now = new Date();
  const due = await prisma.channelSchedule.findMany({
    where: {
      active: true,
      nextRunAt: { lte: now },
      channel: { archivedAt: null, ...(where.accountId ? { accountId: where.accountId } : {}), ...(where.channelId ? { id: where.channelId } : {}) },
    },
    include: { channel: { select: { accountId: true } } },
    take: 200,
  });
  let posted = 0;
  for (const s of due) {
    const rule = { frequency: s.frequency as ScheduleRule["frequency"], dayOfWeek: s.dayOfWeek, dayOfMonth: s.dayOfMonth, hour: s.hour };
    // The most recent due time (≤ now), then the next one after now.
    let runAt = s.nextRunAt;
    for (let next = nextRunAfter(rule, runAt); next <= now; next = nextRunAfter(rule, next)) runAt = next;
    const claimed = await prisma.channelSchedule.updateMany({ where: { id: s.id, nextRunAt: s.nextRunAt }, data: { nextRunAt: nextRunAfter(rule, now) } });
    if (claimed.count === 0) continue;
    const owner = await prisma.account.findUnique({ where: { id: s.channel.accountId }, select: { ownerName: true, name: true } });
    const created = await prisma.channelMessage.createMany({
      data: [{
        channelId: s.channelId,
        senderRole: "ADMIN",
        senderId: s.createdById,
        senderName: owner?.name || owner?.ownerName || "Office",
        body: s.body,
        source: "AUTOMATIC",
        scheduleId: s.id,
        sentAt: runAt,
        emailMembers: s.emailMembers,
      }],
      skipDuplicates: true,
    });
    if (created.count > 0) {
      posted++;
      await prisma.channel.update({ where: { id: s.channelId }, data: { lastMessageAt: runAt } });
    }
  }
  if (posted > 0) await sendDueNotifications(where).catch((e) => console.error("[channels] email", e));
  return posted;
}

// ─── Email ──────────────────────────────────────────────────────────────────

/**
 * Emails members about office messages marked "also email everyone" once
 * they're due (immediately, or when a scheduled post goes out). Each message
 * is claimed before sending so nobody gets it twice.
 */
export async function sendDueNotifications(where: { messageId?: string; accountId?: string; channelId?: string } = {}): Promise<number> {
  const now = new Date();
  const due = await prisma.channelMessage.findMany({
    where: {
      emailMembers: true,
      notifiedAt: null,
      deletedAt: null,
      sentAt: { lte: now },
      ...(where.messageId ? { id: where.messageId } : {}),
      ...(where.channelId ? { channelId: where.channelId } : {}),
      ...(where.accountId ? { channel: { accountId: where.accountId } } : {}),
    },
    include: { channel: { include: { members: { include: { tenant: { select: { id: true, name: true, email: true } } } } } } },
    take: 50,
  });
  let sent = 0;
  for (const m of due) {
    const claimed = await prisma.channelMessage.updateMany({ where: { id: m.id, notifiedAt: null }, data: { notifiedAt: now } });
    if (claimed.count === 0) continue;
    const preview = m.body.length > 600 ? `${m.body.slice(0, 600)}…` : m.body;
    for (const member of m.channel.members) {
      // The tenant, plus household members who want email copies.
      const people = [
        ...(member.tenant.email ? [{ name: member.tenant.name, email: member.tenant.email }] : []),
        ...(await householdContacts(member.tenant.id)).filter((c) => c.email).map((c) => ({ name: c.name, email: c.email! })),
      ];
      for (const person of people) {
        await sendEmail({
          to: person.email,
          subject: `${m.channel.name}: new message from ${m.senderName}`,
          html: emailLayout(
            `<p>Hi ${escapeHtml(person.name)},</p><p><strong>${escapeHtml(m.senderName)}</strong> posted in <strong>${escapeHtml(m.channel.name)}</strong>:</p>` +
              `<blockquote style="margin:12px 0;padding:10px 14px;border-left:3px solid #2563eb;background:#f8fafc;white-space:pre-wrap">${escapeHtml(preview)}</blockquote>` +
              button(`${APP_URL}/tenant/chat/${m.channelId}`, "Open the chat")
          ),
          log: { accountId: m.channel.accountId, tenantId: member.tenant.id, recipientType: "tenant", recipientName: person.name, category: "system" },
        }).catch(() => false);
        sent++;
      }
    }
  }
  return sent;
}
