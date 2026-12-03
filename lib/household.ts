// Household members' own portal logins, and copies of reminders for them.
//
// A household member (Occupant) with portal access logs in with their own
// phone + PIN and gets the same tenant portal as the tenant of record: bills,
// payments, repairs, notices and chat. Reminders the tenant gets by email or
// SMS are copied to members who asked for them.

import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import type { Actor } from "@/lib/collections/actor";
import { conflict, invalid, notFound } from "@/lib/collections/errors";
import { APP_URL, emailLayout, escapeHtml, sendEmail } from "@/lib/email";
import { sendSMS } from "@/lib/sms";
import type { LogContext } from "@/lib/message-log";
import { adminTenant, optionalText } from "@/lib/operations/common";

const PHONE_RE = /^[0-9+\-\s()]{7,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function adminOccupant(actor: Actor, occupantId: string) {
  const occ = await prisma.occupant.findFirst({ where: { id: occupantId, accountId: actor.accountId } });
  if (!occ) throw notFound("Household member not found");
  const tenant = await adminTenant(actor, occ.tenantId); // also checks the account
  return { occ, tenant };
}

/** Another tenant or member already logs in with this phone? */
async function phoneTaken(phone: string, exceptOccupantId?: string): Promise<boolean> {
  const [t, o] = await Promise.all([
    prisma.tenant.findFirst({ where: { phone }, select: { id: true } }),
    prisma.occupant.findFirst({ where: { phone, portalEnabled: true, ...(exceptOccupantId ? { NOT: { id: exceptOccupantId } } : {}) }, select: { id: true } }),
  ]);
  return !!t || !!o;
}

export interface PortalAccessInput {
  phone?: unknown;
  email?: unknown;
  pin?: unknown;
  notifyEmail?: unknown;
  notifySms?: unknown;
  sendLogin?: unknown;
}

const bool = (v: unknown, fallback: boolean) => (v === undefined ? fallback : v === true || v === "true" || v === "on");

/**
 * Turns on (or updates) a member's portal login. The owner chooses the PIN,
 * as for tenants. With sendLogin, the login is emailed and/or texted.
 */
export async function setPortalAccess(actor: Actor, occupantId: string, raw: PortalAccessInput) {
  const { occ, tenant } = await adminOccupant(actor, occupantId);
  if (occ.movedOutOn) throw conflict("This person has moved out");
  if (occ.isPrimary) throw conflict("The tenant of record already has a portal login");

  const phone = typeof raw.phone === "string" ? raw.phone.trim() : occ.phone ?? "";
  if (!phone || !PHONE_RE.test(phone)) throw invalid("Enter the member's mobile number (they log in with it)");
  if (phone === tenant.phone) throw conflict("That's the tenant's own number. Each person needs their own number to log in.");
  if (await phoneTaken(phone, occ.id)) throw conflict("Someone else already logs in with this number");

  const email = raw.email === undefined ? occ.email : optionalText(raw.email, 200);
  if (email && !EMAIL_RE.test(email)) throw invalid("Email address looks invalid");

  const pin = typeof raw.pin === "string" ? raw.pin.trim() : "";
  if (!occ.portalPin && !pin) throw invalid("Set a PIN for the member's first login");
  if (pin && !/^\d{4,12}$/.test(pin)) throw invalid("PIN must be 4–12 digits");

  const saved = await prisma.occupant.update({
    where: { id: occ.id },
    data: {
      phone,
      email,
      portalEnabled: true,
      ...(pin ? { portalPin: await bcrypt.hash(pin, 10) } : {}),
      notifyEmail: bool(raw.notifyEmail, occ.notifyEmail),
      notifySms: bool(raw.notifySms, occ.notifySms),
    },
  });

  let emailed = false;
  let texted = false;
  if (pin && bool(raw.sendLogin, true)) {
    ({ emailed, texted } = await sendMemberLogin(saved.id, pin, !occ.portalEnabled ? "welcome" : "pin_reset"));
  }
  return { id: saved.id, portalEnabled: true, emailed, texted };
}

/** Turn a member's login off; they're signed out on their next request. */
export async function disablePortalAccess(actor: Actor, occupantId: string) {
  const { occ } = await adminOccupant(actor, occupantId);
  await prisma.occupant.update({ where: { id: occ.id }, data: { portalEnabled: false, portalPin: null } });
  return { id: occ.id, portalEnabled: false };
}

/** Change only who gets reminder copies, and how. */
export async function setReminderPrefs(actor: Actor, occupantId: string, raw: { notifyEmail?: unknown; notifySms?: unknown; email?: unknown }) {
  const { occ } = await adminOccupant(actor, occupantId);
  const email = raw.email === undefined ? occ.email : optionalText(raw.email, 200);
  if (email && !EMAIL_RE.test(email)) throw invalid("Email address looks invalid");
  return prisma.occupant.update({
    where: { id: occ.id },
    data: { email, notifyEmail: bool(raw.notifyEmail, occ.notifyEmail), notifySms: bool(raw.notifySms, occ.notifySms) },
    select: { id: true, notifyEmail: true, notifySms: true, email: true },
  });
}

/** Email and/or SMS a member their login. Never throws. */
async function sendMemberLogin(occupantId: string, pin: string, kind: "welcome" | "pin_reset") {
  let emailed = false;
  let texted = false;
  try {
    const o = await prisma.occupant.findUnique({
      where: { id: occupantId },
      include: { tenant: { include: { unit: { include: { property: { include: { account: true } } } } } } },
    });
    if (!o?.phone) return { emailed, texted };
    const account = o.tenant.unit.property.account;
    const place = `${o.tenant.unit.property.name} – Unit ${o.tenant.unit.unitNumber}`;
    const loginUrl = `${APP_URL}/tenant/login`;
    const log: LogContext = { accountId: account.id, tenantId: o.tenantId, recipientType: "tenant", recipientName: o.name, category: "system" };
    if (o.email) {
      const e = escapeHtml;
      emailed = await sendEmail({
        to: o.email,
        subject: kind === "welcome" ? `Your tenant portal login for ${o.tenant.unit.property.name}` : `Your new tenant portal PIN for ${o.tenant.unit.property.name}`,
        html: emailLayout(`
          <h2 style="margin:0 0 8px">${kind === "welcome" ? `Hi ${e(o.name)}!` : "Your PIN was reset"}</h2>
          <p>${e(account.name)} ${kind === "welcome" ? "gave you your own login to the tenant portal" : "set a new PIN for your tenant portal"} for <strong>${e(place)}</strong>, which you share with ${e(o.tenant.name)}.</p>
          <div style="background:#f3f4f6;border-radius:10px;padding:16px;margin:16px 0">
            <p style="margin:0 0 6px">Phone number: <strong>${e(o.phone)}</strong></p>
            <p style="margin:0">PIN: <strong style="letter-spacing:2px">${e(pin)}</strong></p>
          </div>
          <p><a href="${loginUrl}" style="display:inline-block;background:#2563eb;color:#fff;padding:11px 22px;border-radius:8px;text-decoration:none;font-weight:600">Open the tenant portal</a></p>
          <p>You'll see the room's bills, can upload proof of payment, request repairs, read notices and chat with the office.</p>
          <p style="color:#6b7280;font-size:13px">Keep your PIN private. If you forget it, ask ${e(account.name)} to reset it.</p>`),
        log,
      });
    }
    if (o.notifySms || !o.email) {
      texted = await sendSMS(o.phone, `${account.name}: your tenant portal login for ${place}. Phone: ${o.phone} PIN: ${pin}. Log in at ${loginUrl}`, log);
    }
  } catch (err) {
    console.error("[household] login message failed", err);
  }
  return { emailed, texted };
}

// ─── Login ──────────────────────────────────────────────────────────────────

/**
 * Checks a household member's phone + PIN. Returns the member and their
 * tenancy, or null. Used by the tenant sign-in after the tenant lookup fails.
 */
export async function verifyMemberLogin(phone: string, pin: string) {
  const o = await prisma.occupant.findFirst({
    where: { phone, portalEnabled: true, movedOutOn: null, tenant: { isActive: true } },
    include: { tenant: { include: { unit: { include: { property: true } } } } },
  });
  if (!o?.portalPin) return null;
  if (!(await bcrypt.compare(pin, o.portalPin))) return null;
  await prisma.occupant.update({ where: { id: o.id }, data: { lastLoginAt: new Date() } }).catch(() => undefined);
  return o;
}

/** Is this member's login still valid (not turned off, not moved out)? Never throws. */
export async function memberStillActive(occupantId: string, tenantId: string): Promise<boolean> {
  try {
    const o = await prisma.occupant.findFirst({
      where: { id: occupantId, tenantId, portalEnabled: true, movedOutOn: null, tenant: { isActive: true } },
      select: { id: true },
    });
    return !!o;
  } catch {
    return true; // a database hiccup shouldn't sign everyone out
  }
}

/**
 * A tenant's own portal login stays valid only while that tenant is still
 * active and not deleted. Without this a tenant who was deleted (or moved
 * out) and re-added keeps seeing the old record for the life of the cookie.
 */
export async function tenantStillActive(tenantId: string): Promise<boolean> {
  try {
    const t = await prisma.tenant.findFirst({ where: { id: tenantId, isActive: true, deletedAt: null }, select: { id: true } });
    return !!t;
  } catch {
    return true; // a database hiccup shouldn't sign everyone out
  }
}

// ─── Reminder copies ────────────────────────────────────────────────────────

export interface HouseholdContact {
  occupantId: string;
  name: string;
  /** Set only when they want email copies. */
  email: string | null;
  /** Set only when they want SMS copies. */
  phone: string | null;
}

/** Household members of a tenancy who want reminder copies. Never throws. */
export async function householdContacts(tenantId: string): Promise<HouseholdContact[]> {
  try {
    const rows = await prisma.occupant.findMany({
      where: { tenantId, portalEnabled: true, movedOutOn: null, isPrimary: false },
      select: { id: true, name: true, email: true, phone: true, notifyEmail: true, notifySms: true },
    });
    return rows
      .map((o) => ({ occupantId: o.id, name: o.name, email: o.notifyEmail ? o.email : null, phone: o.notifySms ? o.phone : null }))
      .filter((c) => c.email || c.phone);
  } catch (err) {
    console.error("[household] contacts", err);
    return [];
  }
}

/**
 * Sends a copy of a tenant reminder to their household: `email` for members
 * who want email, `sms` for members who want SMS. Each copy is logged under
 * the member's name. Returns how many copies went out. Never throws.
 */
export async function copyToHousehold(
  tenantId: string,
  log: LogContext,
  send: { email?: (to: string, log: LogContext) => Promise<boolean>; sms?: (phone: string, log: LogContext) => Promise<boolean> }
): Promise<number> {
  let n = 0;
  for (const c of await householdContacts(tenantId)) {
    const memberLog: LogContext = { ...log, recipientName: `${c.name} (household)` };
    try {
      if (send.email && c.email && (await send.email(c.email, memberLog))) n++;
      if (send.sms && c.phone && (await send.sms(c.phone, memberLog))) n++;
    } catch (err) {
      console.error("[household] copy failed", err);
    }
  }
  return n;
}
