// Activity history: every add, change and removal made in an account, with
// who did it. Recorded automatically for the models below by a Prisma query
// extension (see lib/prisma.ts), so features don't have to remember to log.
//
// What is left out on purpose:
//  - secrets and private data: passwords, PINs, tokens, signatures, file bytes;
//  - bookkeeping fields that change just by viewing (read markers, "sent at"
//    stamps); an update that only touches those isn't logged at all.
//
// Logging never blocks or breaks the change itself: any failure is swallowed.

import { AsyncLocalStorage } from "node:async_hooks";
import type { Prisma, PrismaClient } from "@prisma/client";

/**
 * Inside prisma.$transaction(fn): the transaction's own client (so "before"
 * reads see the same data and don't need a second connection) and the
 * entries to write once it commits. A rolled-back transaction logs nothing.
 */
interface TxScope {
  tx: unknown;
  pending: Prisma.ActivityLogCreateManyInput[];
}
const txScope = new AsyncLocalStorage<TxScope>();

/** Wraps an interactive transaction so its history is written after commit only. */
export async function runTracked<T>(base: PrismaClient, run: (inner: (tx: unknown) => Promise<T>) => Promise<T>, fn: (tx: unknown) => Promise<T>): Promise<T> {
  if (txScope.getStore()) return run(fn); // nested: the outer transaction flushes
  const scope: TxScope = { tx: null, pending: [] };
  const result = await txScope.run(scope, () => run((tx) => { scope.tx = tx; return fn(tx); }));
  if (scope.pending.length) {
    await base.activityLog.createMany({ data: scope.pending }).catch((err) => console.error("[activity] could not record", err));
  }
  return result;
}

/** Which part of the app each tracked model belongs to (shown as "Area"). */
export const TRACKED: Record<string, string> = {
  Property: "Properties",
  Unit: "Properties",
  Tenant: "Tenants",
  Occupant: "Tenants",
  Payment: "Payments",
  MonthlyLedger: "Monthly bills",
  Invoice: "Payments",
  RentPayment: "Collections",
  Statement: "Collections",
  Charge: "Collections",
  ChargeAdjustment: "Collections",
  RecurringCharge: "Collections",
  MeterReading: "Collections",
  WaterExcessProposal: "Collections",
  VecoReceipt: "Collections",
  ElectricReading: "Electric bill",
  ElectricCharge: "Electric bill",
  ElectricBill: "Electric bill",
  BillingProfile: "Collections setup",
  RoomBilling: "Collections setup",
  MaintenanceRequest: "Repairs",
  MaintenanceUpdate: "Repairs",
  Notice: "Notices",
  DepositTransaction: "Deposits",
  LeaseTerm: "Leases",
  LeaseDocument: "Leases",
  MoveOut: "Move-outs",
  TenancyChecklist: "Checklists",
  ChecklistTemplate: "Checklists",
  Expense: "Expenses",
  PettyCashTransaction: "Petty cash",
  UtilityBill: "Building utilities",
  MasterMeterReading: "Building utilities",
  Contract: "Contracts",
  Automation: "Automations",
  Workflow: "Workflows",
  OwnerWorkflow: "Workflows",
  ReminderConfig: "Reminders",
  Channel: "Channels",
  ChannelSchedule: "Channels",
  PaymentMethod: "Payment methods",
  AccountFeature: "Settings",
  Account: "Settings",
  User: "Staff & caretakers",
  CaretakerProperty: "Staff & caretakers",
};

/** Friendly record type for the history table. */
export const MODEL_LABEL: Record<string, string> = {
  MonthlyLedger: "Monthly bill", RentPayment: "Payment", ChargeAdjustment: "Charge adjustment", RecurringCharge: "Recurring charge",
  MeterReading: "Water reading", WaterExcessProposal: "Water excess", VecoReceipt: "Electricity receipt", ElectricReading: "Electric reading",
  ElectricCharge: "Electric charge", ElectricBill: "Electric bill", BillingProfile: "Billing setup", RoomBilling: "Room billing",
  MaintenanceRequest: "Repair request", MaintenanceUpdate: "Repair update", DepositTransaction: "Deposit", LeaseTerm: "Lease",
  LeaseDocument: "Lease document", MoveOut: "Move-out", TenancyChecklist: "Checklist", ChecklistTemplate: "Checklist template",
  PettyCashTransaction: "Petty cash", UtilityBill: "Utility bill", MasterMeterReading: "Main meter reading", OwnerWorkflow: "Workflow",
  ReminderConfig: "Reminder settings", ChannelSchedule: "Automatic update", PaymentMethod: "Payment method", AccountFeature: "Feature switch",
  Account: "Account settings", User: "User", CaretakerProperty: "Caretaker assignment", Occupant: "Household member",
};

const SECRET = /password|pin|token|secret|apikey|signature|^data$|hash$|sessionid/i;
const NOISE = new Set([
  "updatedAt", "createdAt", "lastReadAt", "adminReadAt", "tenantReadAt", "lastLoginAt", "viewedAt", "notifiedAt",
  "ownerNotifiedAt", "lastMessageAt", "lastSenderRole", "emailedAt", "sentAt", "sendError", "memberCheckedAt",
  "nextRunAt", "lastRunAt", "lastSentAt", "documentHash", "ownerSignedIp", "tenantSignedIp", "tenantUserAgent", "ownerUserAgent",
]);
const LABEL_FIELDS = ["name", "title", "unitNumber", "label", "subject", "description", "category", "number", "month", "billingMonth", "periodKey", "feature", "email"];

type Row = Record<string, unknown> | null | undefined;

function clean(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString();
  if (v && typeof v === "object" && "toString" in v && (v as { constructor?: { name?: string } }).constructor?.name === "Decimal") return String(v);
  if (typeof v === "string" && v.length > 300) return `${v.slice(0, 300)}…`;
  if (v instanceof Uint8Array) return "[file]";
  if (v && typeof v === "object") return "[…]";
  return v;
}

/** { field: [before, after] } for fields that really changed (no secrets, no noise). */
export function diff(before: Row, after: Row): Record<string, [unknown, unknown]> {
  const out: Record<string, [unknown, unknown]> = {};
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  for (const k of keys) {
    if (NOISE.has(k) || SECRET.test(k) || k === "id") continue;
    const a = clean(before?.[k]) ?? null;
    const b = clean(after?.[k]) ?? null;
    if (JSON.stringify(a) !== JSON.stringify(b)) out[k] = [a, b];
  }
  return out;
}

export function labelOf(row: Row): string | null {
  if (!row) return null;
  for (const f of LABEL_FIELDS) {
    const v = row[f];
    if (typeof v === "string" && v.trim()) return v.slice(0, 120);
  }
  return null;
}

interface Who {
  accountId: string | null;
  actorType: string;
  actorId: string | null;
  actorName: string;
}

/** The signed-in person, if this runs inside a request. */
async function currentWho(): Promise<Who | null> {
  try {
    const { auth } = await import("@/lib/auth");
    const session = await auth();
    const u = session?.user as { id?: string; role?: string; accountId?: string; tenantId?: string; occupantId?: string; name?: string } | undefined;
    if (!u?.role || !u.accountId) return null;
    const actorType = u.role === "LANDLORD" ? "OWNER" : u.role === "STAFF" ? "STAFF" : u.role === "TENANT" ? "TENANT" : u.role === "CARETAKER" ? "CARETAKER" : "SYSTEM";
    return { accountId: u.accountId, actorType, actorId: u.occupantId ?? u.tenantId ?? u.id ?? null, actorName: u.name || (actorType === "OWNER" ? "Owner" : actorType.toLowerCase()) };
  } catch {
    return null; // outside a request (cron, scripts): a system change
  }
}

/** The account a row belongs to, for system changes made outside a request. */
async function accountOf(base: PrismaClient, model: string, row: Row): Promise<string | null> {
  if (!row) return null;
  if (model === "Account") return typeof row.id === "string" ? row.id : null;
  if (typeof row.accountId === "string") return row.accountId;
  try {
    if (typeof row.tenantId === "string") {
      const t = await base.tenant.findUnique({ where: { id: row.tenantId }, select: { unit: { select: { property: { select: { accountId: true } } } } } });
      return t?.unit.property.accountId ?? null;
    }
    if (typeof row.propertyId === "string") return (await base.property.findUnique({ where: { id: row.propertyId }, select: { accountId: true } }))?.accountId ?? null;
    if (typeof row.unitId === "string") {
      const u = await base.unit.findUnique({ where: { id: row.unitId }, select: { property: { select: { accountId: true } } } });
      return u?.property.accountId ?? null;
    }
    if (model === "Unit" && typeof row.propertyId === "string") return null;
  } catch {
    // fall through
  }
  return null;
}

const delegate = (base: PrismaClient, model: string) => (base as unknown as Record<string, { findUnique: (a: unknown) => Promise<Row> }>)[model.charAt(0).toLowerCase() + model.slice(1)];

/**
 * Wraps a write on a tracked model: reads the row before (update/delete),
 * runs the write, then records who changed what. Returns the write's result.
 */
export async function withActivity(
  base: PrismaClient,
  ctx: { model?: string; operation: string; args: Record<string, unknown>; query: (args: unknown) => Promise<unknown> }
): Promise<unknown> {
  const { model, operation, args, query } = ctx;
  const area = model ? TRACKED[model] : undefined;
  const WRITE = ["create", "update", "upsert", "delete", "createMany", "deleteMany", "createManyAndReturn"];
  if (!model || !area || !WRITE.includes(operation)) return query(args);

  const scope = txScope.getStore();
  const reader = (scope?.tx ?? base) as PrismaClient;
  let before: Row = null;
  if ((operation === "update" || operation === "delete" || operation === "upsert") && args.where) {
    before = await delegate(reader, model)?.findUnique({ where: args.where }).catch(() => null);
  }
  const result = await query(args);

  try {
    const after = operation === "delete" ? null : operation.endsWith("Many") || operation === "createManyAndReturn" ? null : (result as Row);
    const action =
      operation === "delete" || operation === "deleteMany" ? "DELETE" : operation === "upsert" ? (before ? "UPDATE" : "CREATE") : operation.startsWith("create") ? "CREATE" : "UPDATE";
    const count = operation.endsWith("Many") || operation === "createManyAndReturn" ? Number((result as { count?: number })?.count ?? (Array.isArray(result) ? result.length : 0)) : null;
    if (count === 0) return result;

    let changes: Record<string, [unknown, unknown]> | null = null;
    if (action === "UPDATE") {
      changes = diff(before, after);
      if (Object.keys(changes).length === 0) return result; // only bookkeeping fields changed
    } else if (action === "CREATE" && after) {
      changes = diff(null, after);
    } else if (action === "DELETE" && before) {
      changes = diff(before, null);
    }

    // A tenant moving to or out of the trash reads better as delete / restore.
    let finalAction = action;
    if (model === "Tenant" && changes?.deletedAt) finalAction = changes.deletedAt[1] ? "DELETE" : "RESTORE";
    if (model === "Unit" && changes?.removedAt) finalAction = changes.removedAt[1] ? "DELETE" : "RESTORE";

    const who = await currentWho();
    const row = after ?? before;
    const accountId = who?.accountId ?? (await accountOf(reader, model, row));
    if (!accountId) return result;
    const entry: Prisma.ActivityLogCreateManyInput = {
        accountId,
        actorType: who?.actorType ?? "SYSTEM",
        actorId: who?.actorId ?? null,
        actorName: who?.actorName ?? "TenantHub (automatic)",
        area,
        model,
        action: finalAction,
        recordId: typeof row?.id === "string" ? row.id : null,
        label: labelOf(row),
        changes: changes && Object.keys(changes).length ? (changes as Prisma.InputJsonValue) : undefined,
        count,
    };
    if (scope) scope.pending.push(entry); // written when the transaction commits
    else await base.activityLog.create({ data: entry });
  } catch (err) {
    console.error("[activity] could not record", model, operation, err);
  }
  return result;
}
