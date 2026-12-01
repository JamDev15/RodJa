// Reading the activity history: filters for the History page, a tenant's own
// history, and the spreadsheet download.

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { MODEL_LABEL, TRACKED } from "@/lib/activity";
import type { Sheet } from "@/lib/export/datasets";

const MANILA = 8 * 3600_000;
export const PAGE_SIZE = 100;
export const MAX_DOWNLOAD = 20_000;

export const AREAS = [...new Set(Object.values(TRACKED))].sort();
export const ACTIONS = ["CREATE", "UPDATE", "DELETE", "RESTORE"] as const;
export const ACTION_LABEL: Record<string, string> = { CREATE: "Added", UPDATE: "Changed", DELETE: "Removed", RESTORE: "Restored" };

export interface ActivityFilter {
  from?: string; // YYYY-MM-DD (Manila)
  to?: string;
  area?: string;
  action?: string;
  who?: string; // OWNER | STAFF | TENANT | CARETAKER | SYSTEM
  q?: string;
  tenantId?: string;
}

const dayStart = (d: string) => new Date(new Date(`${d}T00:00:00Z`).getTime() - MANILA);

export function activityWhere(accountId: string, f: ActivityFilter): Prisma.ActivityLogWhereInput {
  const and: Prisma.ActivityLogWhereInput[] = [{ accountId }];
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (f.from && iso.test(f.from)) and.push({ createdAt: { gte: dayStart(f.from) } });
  if (f.to && iso.test(f.to)) and.push({ createdAt: { lt: new Date(dayStart(f.to).getTime() + 24 * 3600_000) } });
  if (f.area && AREAS.includes(f.area)) and.push({ area: f.area });
  if (f.action && (ACTIONS as readonly string[]).includes(f.action)) and.push({ action: f.action });
  if (f.who) and.push({ actorType: f.who });
  if (f.q?.trim()) {
    const q = f.q.trim().slice(0, 80);
    and.push({ OR: [{ label: { contains: q, mode: "insensitive" } }, { actorName: { contains: q, mode: "insensitive" } }, { model: { contains: q, mode: "insensitive" } }] });
  }
  if (f.tenantId) {
    // The tenant's own record, plus anything that names them (payments, bills, household…).
    and.push({ OR: [{ model: "Tenant", recordId: f.tenantId }, { changes: { path: ["tenantId"], array_contains: [f.tenantId] } }] });
  }
  return { AND: and };
}

export interface ActivityItem {
  id: string;
  at: string;
  who: string;
  actorType: string;
  area: string;
  what: string;
  action: string;
  label: string | null;
  recordId: string | null;
  model: string;
  count: number | null;
  changes: [string, unknown, unknown][];
}

const FIELD_LABEL: Record<string, string> = {
  isActive: "Active", rentAmount: "Rent", amount: "Amount", dueDay: "Due day", moveInDate: "Move-in", moveOutDate: "Move-out",
  status: "Status", phone: "Phone", email: "Email", name: "Name", title: "Title", unitNumber: "Room", deletedAt: "Deleted",
  electricAmount: "Electric", waterAmount: "Water", otherAmount: "Other", rentPaid: "Rent paid", electricPaid: "Electric paid",
  waterPaid: "Water paid", otherPaid: "Other paid", amountCentavos: "Amount", accountNumber: "Account number", accountName: "Account name",
};
export const fieldLabel = (k: string) => FIELD_LABEL[k] ?? k.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

function toItem(r: { id: string; createdAt: Date; actorName: string; actorType: string; area: string; model: string; action: string; label: string | null; recordId: string | null; count: number | null; changes: Prisma.JsonValue }): ActivityItem {
  const ch = (r.changes && typeof r.changes === "object" && !Array.isArray(r.changes) ? r.changes : {}) as Record<string, [unknown, unknown]>;
  return {
    id: r.id,
    at: r.createdAt.toISOString(),
    who: r.actorName,
    actorType: r.actorType,
    area: r.area,
    what: MODEL_LABEL[r.model] ?? r.model,
    model: r.model,
    action: r.action,
    label: r.label,
    recordId: r.recordId,
    count: r.count,
    changes: Object.entries(ch).filter(([k]) => !k.endsWith("Id") && k !== "accountId").map(([k, v]) => [k, Array.isArray(v) ? v[0] : null, Array.isArray(v) ? v[1] : null]),
  };
}

export async function listActivity(accountId: string, f: ActivityFilter, page = 1): Promise<{ items: ActivityItem[]; total: number }> {
  const where = activityWhere(accountId, f);
  const [rows, total] = await Promise.all([
    prisma.activityLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (Math.max(1, page) - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    prisma.activityLog.count({ where }),
  ]);
  return { items: rows.map(toItem), total };
}

const fmtVal = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : typeof v === "boolean" ? (v ? "Yes" : "No") : String(v));

export function describeChanges(item: ActivityItem): string {
  if (item.count != null) return `${item.count} record${item.count === 1 ? "" : "s"}`;
  if (item.action === "UPDATE") return item.changes.map(([k, a, b]) => `${fieldLabel(k)}: ${fmtVal(a)} → ${fmtVal(b)}`).join("; ");
  return "";
}

/** The filtered history as a spreadsheet (newest first). */
export async function activitySheet(accountId: string, f: ActivityFilter): Promise<Sheet> {
  const rows = await prisma.activityLog.findMany({ where: activityWhere(accountId, f), orderBy: { createdAt: "desc" }, take: MAX_DOWNLOAD });
  const fmt = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });
  return {
    key: "activity" as Sheet["key"],
    title: "Activity history",
    columns: [
      { key: "when", label: "When (Manila)", kind: "text", width: 22 },
      { key: "who", label: "Who", kind: "text", width: 22 },
      { key: "role", label: "Role", kind: "text", width: 10 },
      { key: "action", label: "Action", kind: "text", width: 10 },
      { key: "area", label: "Area", kind: "text", width: 18 },
      { key: "what", label: "What", kind: "text", width: 18 },
      { key: "item", label: "Item", kind: "text", width: 28 },
      { key: "details", label: "Details", kind: "text", width: 60 },
    ],
    rows: rows.map(toItem).map((i) => ({
      when: fmt.format(new Date(i.at)),
      who: i.who,
      role: i.actorType.charAt(0) + i.actorType.slice(1).toLowerCase(),
      action: ACTION_LABEL[i.action] ?? i.action,
      area: i.area,
      what: i.what,
      item: i.label ?? "",
      details: describeChanges(i),
    })),
  };
}
