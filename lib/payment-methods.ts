// How tenants pay the owner: GCash, Maya, bank accounts or other, each with
// an optional QR code. Shown in the tenant portal (Pay, Bills, Home) and,
// through the account's summary fields, in bill emails and invoices.

import { prisma } from "@/lib/prisma";
import { requireAdmin, type Actor } from "@/lib/collections/actor";
import { invalid, notFound } from "@/lib/collections/errors";
import { readUpload, storeFile } from "@/lib/collections/files";

export const METHOD_TYPES = ["GCASH", "MAYA", "BANK", "OTHER"] as const;
export type MethodType = (typeof METHOD_TYPES)[number];

/** Common banks in the Philippines, for the bank picker ("Other" lets the owner type one). */
export const PH_BANKS = [
  "BDO", "BPI", "Metrobank", "Landbank", "PNB", "Security Bank", "UnionBank", "China Bank", "RCBC", "EastWest",
  "PSBank", "AUB", "Bank of Commerce", "Maybank", "DBP", "PBCom", "Robinsons Bank", "Sterling Bank", "CTBC",
  "GoTyme", "SeaBank", "CIMB", "Tonik", "Maya Bank", "UNO Digital Bank", "ING", "OwnBank",
] as const;

export const MAX_METHODS = 12;

export interface PaymentMethodView {
  id: string;
  type: MethodType;
  /** "GCash", "Maya", "BDO", or the other service's name. */
  label: string;
  bankName: string | null;
  accountName: string;
  accountNumber: string;
  qrFileId: string | null;
  instructions: string | null;
  active: boolean;
}

export function methodLabel(type: string, bankName: string | null): string {
  if (type === "GCASH") return "GCash";
  if (type === "MAYA") return "Maya";
  return bankName?.trim() || (type === "BANK" ? "Bank transfer" : "Other");
}

function toView(m: { id: string; type: string; bankName: string | null; accountName: string; accountNumber: string; qrFileId: string | null; instructions: string | null; active: boolean }): PaymentMethodView {
  return { ...m, type: m.type as MethodType, label: methodLabel(m.type, m.bankName) };
}

/**
 * The account's payment methods. With none set up yet, falls back to the
 * older GCash / Maya / bank fields from Settings so tenants still see them.
 * Never throws (a missing table just means the fallback).
 */
export async function paymentMethodsFor(accountId: string, opts: { includeInactive?: boolean } = {}): Promise<PaymentMethodView[]> {
  try {
    const rows = await prisma.paymentMethod.findMany({
      where: { accountId, ...(opts.includeInactive ? {} : { active: true }) },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    if (rows.length > 0 || opts.includeInactive) return rows.map(toView);
  } catch (err) {
    console.error("[payment-methods] could not read; using account fields", err);
  }
  const a = await prisma.account.findUnique({ where: { id: accountId }, select: { name: true, ownerName: true, gcashNumber: true, mayaNumber: true, bankDetails: true } });
  if (!a) return [];
  const who = a.ownerName || a.name;
  const legacy: PaymentMethodView[] = [];
  if (a.gcashNumber) legacy.push({ id: "legacy-gcash", type: "GCASH", label: "GCash", bankName: null, accountName: who, accountNumber: a.gcashNumber, qrFileId: null, instructions: null, active: true });
  if (a.mayaNumber) legacy.push({ id: "legacy-maya", type: "MAYA", label: "Maya", bankName: null, accountName: who, accountNumber: a.mayaNumber, qrFileId: null, instructions: null, active: true });
  if (a.bankDetails) legacy.push({ id: "legacy-bank", type: "BANK", label: "Bank transfer", bankName: null, accountName: who, accountNumber: a.bankDetails, qrFileId: null, instructions: null, active: true });
  return legacy;
}

/** One line per method, for emails and invoices: "GCash: 0917… (Juan Santos)". */
export function methodsSummary(methods: PaymentMethodView[]): string {
  return methods.map((m) => `${m.label}: ${m.accountNumber} (${m.accountName})`).join("\n");
}

// ─── Owner: manage ──────────────────────────────────────────────────────────

export interface MethodInput {
  type?: unknown;
  bankName?: unknown;
  accountName?: unknown;
  accountNumber?: unknown;
  instructions?: unknown;
  active?: unknown;
  qr?: File | null;
  removeQr?: unknown;
}

const text = (v: unknown, label: string, max: number, required: boolean): string | null => {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) {
    if (required) throw invalid(`${label} is required`);
    return null;
  }
  if (s.length > max) throw invalid(`${label} is too long (max ${max} characters)`);
  return s;
};

async function storeQr(actor: Actor, file: File): Promise<string> {
  const upload = await readUpload(file);
  if (!upload.kind.mime.startsWith("image/")) throw invalid("The QR code must be an image (JPG or PNG screenshot)");
  const stored = await storeFile({ actor, accountId: actor.accountId, propertyId: null, tenantId: null, purpose: "PAYMENT_QR", file }, upload);
  return stored.id;
}

function parse(raw: MethodInput, partial: boolean) {
  const out: Record<string, unknown> = {};
  if (!partial || raw.type !== undefined) {
    if (!(METHOD_TYPES as readonly unknown[]).includes(raw.type)) throw invalid("Choose GCash, Maya, Bank or Other");
    out.type = raw.type;
  }
  const type = (out.type ?? raw.type) as string | undefined;
  if (!partial || raw.bankName !== undefined) {
    const bank = text(raw.bankName, type === "OTHER" ? "Name of the payment service" : "Bank", 60, type === "BANK" || type === "OTHER");
    out.bankName = type === "GCASH" || type === "MAYA" ? null : bank;
  }
  if (!partial || raw.accountName !== undefined) out.accountName = text(raw.accountName, "Account name", 120, true);
  if (!partial || raw.accountNumber !== undefined) {
    const n = text(raw.accountNumber, type === "GCASH" || type === "MAYA" ? "Mobile number" : "Account number", 60, true)!;
    if ((type === "GCASH" || type === "MAYA") && !/^[0-9+\-\s()]{7,20}$/.test(n)) throw invalid("Enter the GCash/Maya mobile number");
    out.accountNumber = n;
  }
  if (!partial || raw.instructions !== undefined) out.instructions = text(raw.instructions, "Notes", 300, false);
  if (raw.active !== undefined) out.active = raw.active === true || raw.active === "true";
  return out;
}

export async function createPaymentMethod(actor: Actor | null, raw: MethodInput) {
  requireAdmin(actor);
  const count = await prisma.paymentMethod.count({ where: { accountId: actor.accountId } });
  if (count >= MAX_METHODS) throw invalid(`You can add up to ${MAX_METHODS} payment methods`);
  const data = parse(raw, false);
  const qrFileId = raw.qr ? await storeQr(actor, raw.qr) : null;
  const created = await prisma.paymentMethod.create({
    data: { ...(data as { type: string; accountName: string; accountNumber: string }), bankName: data.bankName as string | null, instructions: data.instructions as string | null, accountId: actor.accountId, qrFileId, sortOrder: count },
    select: { id: true },
  });
  await syncAccountSummary(actor.accountId);
  return created;
}

export async function updatePaymentMethod(actor: Actor | null, id: string, raw: MethodInput) {
  requireAdmin(actor);
  const m = await prisma.paymentMethod.findFirst({ where: { id, accountId: actor.accountId } });
  if (!m) throw notFound("Payment method not found");
  const data = parse({ ...raw, type: raw.type ?? m.type }, true);
  if (raw.qr) data.qrFileId = await storeQr(actor, raw.qr);
  else if (raw.removeQr === true || raw.removeQr === "true") data.qrFileId = null;
  await prisma.paymentMethod.update({ where: { id: m.id }, data });
  await syncAccountSummary(actor.accountId);
  return { id: m.id };
}

export async function deletePaymentMethod(actor: Actor | null, id: string) {
  requireAdmin(actor);
  const res = await prisma.paymentMethod.deleteMany({ where: { id, accountId: actor.accountId } });
  if (res.count === 0) throw notFound("Payment method not found");
  await syncAccountSummary(actor.accountId);
  return { deleted: true };
}

/** Move a method up or down in the list tenants see. */
export async function movePaymentMethod(actor: Actor | null, id: string, direction: "up" | "down") {
  requireAdmin(actor);
  const rows = await prisma.paymentMethod.findMany({ where: { accountId: actor.accountId }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true } });
  const i = rows.findIndex((r) => r.id === id);
  if (i < 0) throw notFound("Payment method not found");
  const j = direction === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= rows.length) return { moved: false };
  [rows[i], rows[j]] = [rows[j], rows[i]];
  await prisma.$transaction(rows.map((r, k) => prisma.paymentMethod.update({ where: { id: r.id }, data: { sortOrder: k } })));
  await syncAccountSummary(actor.accountId);
  return { moved: true };
}

/**
 * Keeps the account's older GCash / Maya / bank fields in step with the
 * payment methods, so every email, reminder and invoice that already prints
 * them shows the current details without further changes.
 */
async function syncAccountSummary(accountId: string) {
  const rows = (await prisma.paymentMethod.findMany({ where: { accountId, active: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] })).map(toView);
  const gcash = rows.find((r) => r.type === "GCASH");
  const maya = rows.find((r) => r.type === "MAYA");
  const others = rows.filter((r) => r.type === "BANK" || r.type === "OTHER");
  await prisma.account.update({
    where: { id: accountId },
    data: {
      gcashNumber: gcash ? gcash.accountNumber.slice(0, 30) : null,
      mayaNumber: maya ? maya.accountNumber.slice(0, 30) : null,
      bankDetails: others.length ? others.map((o) => `${o.label} ${o.accountNumber} – ${o.accountName}`).join("; ").slice(0, 500) : null,
    },
  });
}
