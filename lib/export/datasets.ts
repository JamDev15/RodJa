// Data export: every dataset an owner can download, scoped to their account
// and filtered to a month, a year, or all time. Secrets (portal PINs,
// signing tokens, signatures, file contents) are never included.

import { prisma } from "@/lib/prisma";

export type ColumnKind = "text" | "number" | "pesos" | "date" | "bool";
export interface Column { key: string; label: string; kind: ColumnKind; width?: number }
export type Row = Record<string, string | number | boolean | null | undefined>;
export interface Sheet { key: DatasetKey; title: string; columns: Column[]; rows: Row[] }

export type Period = { kind: "all" } | { kind: "month"; month: string } | { kind: "year"; year: string };

export const DATASETS = {
  properties: { label: "Properties and units", hint: "Every unit with its property, rent and current tenant", periodNote: "Current list" },
  tenants: { label: "Tenants", hint: "Contact details, unit, move-in and move-out", periodNote: "Tenants living there during the period" },
  ledger: { label: "Monthly bill tracker", hint: "Rent, electric, water and other per tenant per month, with what's paid and owed", periodNote: "By bill month" },
  payments: { label: "Payments (rent)", hint: "Rent payments recorded or uploaded by tenants", periodNote: "By payment month" },
  statements: { label: "Statements", hint: "Twice-monthly statements and their totals (statement billing)", periodNote: "By billing month" },
  charges: { label: "Statement charges", hint: "Every line on every statement: rent, water, electricity, penalties…", periodNote: "By billing month" },
  collections: { label: "Statement payments", hint: "Payments against statements, with receipt numbers", periodNote: "By date paid" },
  deposits: { label: "Deposits and advance rent", hint: "Money received, applied, refunded or forfeited", periodNote: "By date" },
  expenses: { label: "Expenses", hint: "Operating expenses and their status", periodNote: "By date incurred" },
  pettycash: { label: "Petty cash", hint: "Top-ups, spending and counts", periodNote: "By date" },
  utilities: { label: "Building utility bills", hint: "Master water and common-area electricity bills", periodNote: "By billing month" },
  maintenance: { label: "Maintenance requests", hint: "Repairs with status, urgency and dates", periodNote: "By date submitted" },
  messages: { label: "Message history", hint: "Emails and SMS sent to tenants and you", periodNote: "By date sent" },
  contracts: { label: "Contracts", hint: "Contracts with status and signing dates", periodNote: "By date created" },
} as const;
export type DatasetKey = keyof typeof DATASETS;
export const DATASET_KEYS = Object.keys(DATASETS) as DatasetKey[];

export function isDatasetKey(v: string): v is DatasetKey {
  return (DATASET_KEYS as string[]).includes(v);
}

// ─── Periods (Manila time) ───────────────────────────────────────────────────

const MANILA_MS = 8 * 3600_000;
const manilaDate = (d: Date | null | undefined) => (d ? new Date(d.getTime() + MANILA_MS).toISOString().slice(0, 10) : null);
const pesos = (centavos: number | null | undefined) => (centavos == null ? null : centavos / 100);

export function parsePeriod(kind: unknown, value: unknown): Period {
  if (kind === "month") {
    if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) throw new Error("Choose a month");
    return { kind: "month", month: value };
  }
  if (kind === "year") {
    if (typeof value !== "string" || !/^\d{4}$/.test(value)) throw new Error("Choose a year");
    return { kind: "year", year: value };
  }
  return { kind: "all" };
}

export function periodLabel(p: Period): string {
  if (p.kind === "month") return p.month;
  if (p.kind === "year") return p.year;
  return "all-time";
}

/** Month keys (YYYY-MM) and instants [from, to) covering the period, or null for all time. */
export function periodBounds(p: Period): { fromMonth: string; toMonth: string; from: Date; to: Date } | null {
  if (p.kind === "all") return null;
  const [y, m] = p.kind === "month" ? p.month.split("-").map(Number) : [Number(p.year), 1];
  const endY = p.kind === "month" ? (m === 12 ? y + 1 : y) : y + 1;
  const endM = p.kind === "month" ? (m === 12 ? 1 : m + 1) : 1;
  const from = new Date(Date.UTC(y, m - 1, 1) - MANILA_MS);
  const to = new Date(Date.UTC(endY, endM - 1, 1) - MANILA_MS);
  const fromMonth = `${y}-${String(m).padStart(2, "0")}`;
  const toMonth = p.kind === "month" ? p.month : `${y}-12`;
  return { fromMonth, toMonth, from, to };
}

// ─── Datasets ────────────────────────────────────────────────────────────────

const unitLabel = (u: { unitNumber: string; property: { name: string } } | null | undefined) => (u ? `${u.property.name} – ${u.unitNumber}` : "");

export async function buildSheet(accountId: string, key: DatasetKey, period: Period): Promise<Sheet> {
  const b = periodBounds(period);
  const monthIn = b ? { gte: b.fromMonth, lte: b.toMonth } : undefined;
  const dateIn = b ? { gte: b.from, lt: b.to } : undefined;
  const title = DATASETS[key].label;
  const tenantNames = async (ids: (string | null)[]) => {
    const list = await prisma.tenant.findMany({ where: { id: { in: ids.filter((x): x is string => !!x) } }, select: { id: true, name: true, unit: { select: { unitNumber: true, property: { select: { name: true } } } } } });
    return new Map(list.map((t) => [t.id, t]));
  };
  const propertyNames = async () => new Map((await prisma.property.findMany({ where: { accountId }, select: { id: true, name: true } })).map((p) => [p.id, p.name]));

  switch (key) {
    case "properties": {
      const units = await prisma.unit.findMany({
        where: { property: { accountId } },
        include: { property: true, tenants: { where: { isActive: true }, select: { name: true }, take: 1 } },
        orderBy: [{ property: { name: "asc" } }, { unitNumber: "asc" }],
      });
      return {
        key, title,
        columns: [
          { key: "property", label: "Property", kind: "text", width: 24 }, { key: "address", label: "Address", kind: "text", width: 30 }, { key: "type", label: "Type", kind: "text" },
          { key: "unit", label: "Unit", kind: "text" }, { key: "floor", label: "Floor", kind: "text" }, { key: "rent", label: "Rent (₱)", kind: "pesos" },
          { key: "deposit", label: "Deposit (₱)", kind: "pesos" }, { key: "status", label: "Status", kind: "text" }, { key: "tenant", label: "Current tenant", kind: "text", width: 22 },
        ],
        rows: units.map((u) => ({ property: u.property.name, address: u.property.address, type: u.property.type, unit: u.unitNumber, floor: u.floor, rent: u.rentAmount, deposit: u.depositAmount, status: u.status, tenant: u.tenants[0]?.name ?? "" })),
      };
    }
    case "tenants": {
      const tenants = await prisma.tenant.findMany({
        where: {
          unit: { property: { accountId } },
          ...(b ? { moveInDate: { lt: b.to }, OR: [{ moveOutDate: null }, { moveOutDate: { gte: b.from } }] } : {}),
        },
        include: { unit: { include: { property: true } } },
        orderBy: [{ unit: { property: { name: "asc" } } }, { unit: { unitNumber: "asc" } }],
      });
      return {
        key, title,
        columns: [
          { key: "name", label: "Name", kind: "text", width: 24 }, { key: "phone", label: "Phone", kind: "text", width: 16 }, { key: "email", label: "Email", kind: "text", width: 26 },
          { key: "unit", label: "Property – unit", kind: "text", width: 26 }, { key: "rent", label: "Unit rent (₱)", kind: "pesos" }, { key: "moveIn", label: "Move-in", kind: "date" },
          { key: "moveOut", label: "Move-out", kind: "date" }, { key: "active", label: "Active", kind: "bool" }, { key: "dueDay", label: "Rent due day", kind: "number" },
          { key: "occupants", label: "Occupants", kind: "number" }, { key: "deposit", label: "Deposit (₱)", kind: "pesos" }, { key: "depositPaid", label: "Deposit paid", kind: "bool" },
          { key: "emergency", label: "Emergency contact", kind: "text", width: 22 },
        ],
        rows: tenants.map((t) => ({
          name: t.name, phone: t.phone, email: t.email, unit: unitLabel(t.unit), rent: t.unit.rentAmount, moveIn: manilaDate(t.moveInDate), moveOut: manilaDate(t.moveOutDate),
          active: t.isActive, dueDay: t.dueDay, occupants: t.occupantCount, deposit: t.depositAmount, depositPaid: t.depositPaid, emergency: t.emergencyContact,
        })),
      };
    }
    case "ledger": {
      const rows = await prisma.monthlyLedger.findMany({
        where: { tenant: { unit: { property: { accountId } } }, ...(monthIn ? { month: monthIn } : {}) },
        include: { tenant: { include: { unit: { include: { property: true } } } } },
        orderBy: [{ month: "asc" }, { tenant: { name: "asc" } }],
      });
      const owed = (billed: number | null, paid: number | null, isPaid: boolean) => (!billed ? 0 : paid != null ? Math.max(0, billed - paid) : isPaid ? 0 : billed);
      return {
        key, title,
        columns: [
          { key: "month", label: "Month", kind: "text" }, { key: "tenant", label: "Tenant", kind: "text", width: 22 }, { key: "unit", label: "Property – unit", kind: "text", width: 26 },
          { key: "rent", label: "Rent (₱)", kind: "pesos" }, { key: "rentPaid", label: "Rent paid (₱)", kind: "pesos" },
          { key: "electric", label: "Electric (₱)", kind: "pesos" }, { key: "electricPaid", label: "Electric paid (₱)", kind: "pesos" },
          { key: "water", label: "Water (₱)", kind: "pesos" }, { key: "waterPaid", label: "Water paid (₱)", kind: "pesos" },
          { key: "otherLabel", label: "Other (what)", kind: "text" }, { key: "other", label: "Other (₱)", kind: "pesos" }, { key: "otherPaid", label: "Other paid (₱)", kind: "pesos" },
          { key: "carry", label: "Carry-over (₱)", kind: "pesos" }, { key: "outstanding", label: "Outstanding (₱)", kind: "pesos" }, { key: "notes", label: "Notes", kind: "text", width: 30 },
        ],
        rows: rows.map((r) => {
          const paidOf = (billed: number | null, paid: number | null, isPaid: boolean) => (!billed ? null : paid ?? (isPaid ? billed : 0));
          const outstanding =
            owed(r.rentAmount, r.rentPaidAmount, r.rentPaid) + owed(r.electricAmount, r.electricPaidAmount, r.electricPaid) + owed(r.waterAmount, r.waterPaidAmount, r.waterPaid) + owed(r.otherAmount, r.otherPaidAmount, r.otherPaid) + (r.balancePaid ? 0 : r.balance);
          return {
            month: r.month, tenant: r.tenant.name, unit: unitLabel(r.tenant.unit),
            rent: r.rentAmount || null, rentPaid: paidOf(r.rentAmount, r.rentPaidAmount, r.rentPaid),
            electric: r.electricAmount, electricPaid: paidOf(r.electricAmount, r.electricPaidAmount, r.electricPaid),
            water: r.waterAmount, waterPaid: paidOf(r.waterAmount, r.waterPaidAmount, r.waterPaid),
            otherLabel: r.otherLabel, other: r.otherAmount, otherPaid: paidOf(r.otherAmount, r.otherPaidAmount, r.otherPaid),
            carry: r.balance || null, outstanding: Math.round(outstanding * 100) / 100, notes: r.notes,
          };
        }),
      };
    }
    case "payments": {
      const rows = await prisma.payment.findMany({
        where: { tenant: { unit: { property: { accountId } } }, ...(monthIn ? { month: monthIn } : {}) },
        include: { tenant: { include: { unit: { include: { property: true } } } } },
        orderBy: [{ month: "asc" }, { createdAt: "asc" }],
      });
      return {
        key, title,
        columns: [
          { key: "month", label: "Month", kind: "text" }, { key: "tenant", label: "Tenant", kind: "text", width: 22 }, { key: "unit", label: "Property – unit", kind: "text", width: 26 },
          { key: "amount", label: "Amount (₱)", kind: "pesos" }, { key: "status", label: "Status", kind: "text" }, { key: "method", label: "Method", kind: "text" },
          { key: "due", label: "Due date", kind: "date" }, { key: "paid", label: "Date paid", kind: "date" }, { key: "notes", label: "Notes", kind: "text", width: 30 }, { key: "rejected", label: "Rejected reason", kind: "text", width: 24 },
        ],
        rows: rows.map((p) => ({ month: p.month, tenant: p.tenant.name, unit: unitLabel(p.tenant.unit), amount: p.amount, status: p.status, method: p.method, due: manilaDate(p.dueDate), paid: manilaDate(p.paidDate), notes: p.notes, rejected: p.rejectedReason })),
      };
    }
    case "statements": {
      const rows = await prisma.statement.findMany({ where: { accountId, ...(monthIn ? { billingMonth: monthIn } : {}) }, orderBy: [{ cycleDate: "asc" }] });
      const t = await tenantNames(rows.map((r) => r.tenantId));
      return {
        key, title,
        columns: [
          { key: "number", label: "Statement no.", kind: "text", width: 18 }, { key: "month", label: "Billing month", kind: "text" }, { key: "cycle", label: "Cycle date", kind: "date" },
          { key: "tenant", label: "Tenant", kind: "text", width: 22 }, { key: "unit", label: "Property – unit", kind: "text", width: 26 }, { key: "status", label: "Status", kind: "text" },
          { key: "previous", label: "Previous balance (₱)", kind: "pesos" }, { key: "charges", label: "Current charges (₱)", kind: "pesos" }, { key: "penalties", label: "Penalties (₱)", kind: "pesos" },
          { key: "credit", label: "Credit applied (₱)", kind: "pesos" }, { key: "total", label: "Total due (₱)", kind: "pesos" }, { key: "due", label: "Due date", kind: "date" }, { key: "sent", label: "Sent", kind: "date" },
        ],
        rows: rows.map((s) => ({
          number: s.number, month: s.billingMonth, cycle: manilaDate(s.cycleDate), tenant: t.get(s.tenantId)?.name ?? "", unit: unitLabel(t.get(s.tenantId)?.unit), status: s.status,
          previous: pesos(s.previousBalanceCentavos), charges: pesos(s.currentChargesCentavos), penalties: pesos(s.penaltiesCentavos), credit: pesos(s.unappliedCreditCentavos), total: pesos(s.totalDueCentavos), due: manilaDate(s.dueDate), sent: manilaDate(s.sentAt),
        })),
      };
    }
    case "charges": {
      const rows = await prisma.charge.findMany({ where: { accountId, ...(monthIn ? { billingMonth: monthIn } : {}) }, orderBy: [{ billingMonth: "asc" }, { dueDate: "asc" }] });
      const t = await tenantNames(rows.map((r) => r.tenantId));
      return {
        key, title,
        columns: [
          { key: "month", label: "Billing month", kind: "text" }, { key: "tenant", label: "Tenant", kind: "text", width: 22 }, { key: "unit", label: "Property – unit", kind: "text", width: 26 },
          { key: "type", label: "Type", kind: "text" }, { key: "description", label: "Description", kind: "text", width: 34 }, { key: "amount", label: "Amount (₱)", kind: "pesos" },
          { key: "status", label: "Status", kind: "text" }, { key: "due", label: "Due date", kind: "date" },
        ],
        rows: rows.map((c) => ({ month: c.billingMonth, tenant: t.get(c.tenantId)?.name ?? "", unit: unitLabel(t.get(c.tenantId)?.unit), type: c.type, description: c.description, amount: pesos(c.amountCentavos), status: c.status, due: manilaDate(c.dueDate) })),
      };
    }
    case "collections": {
      const rows = await prisma.rentPayment.findMany({ where: { accountId, ...(dateIn ? { paidOn: dateIn } : {}) }, orderBy: { paidOn: "asc" } });
      const t = await tenantNames(rows.map((r) => r.tenantId));
      return {
        key, title,
        columns: [
          { key: "paidOn", label: "Date paid", kind: "date" }, { key: "tenant", label: "Tenant", kind: "text", width: 22 }, { key: "unit", label: "Property – unit", kind: "text", width: 26 },
          { key: "amount", label: "Amount (₱)", kind: "pesos" }, { key: "method", label: "Method", kind: "text" }, { key: "reference", label: "Reference no.", kind: "text", width: 18 },
          { key: "status", label: "Status", kind: "text" }, { key: "receipt", label: "Receipt no.", kind: "text" }, { key: "reviewed", label: "Reviewed", kind: "date" },
          { key: "reason", label: "Rejected / reversed reason", kind: "text", width: 28 },
        ],
        rows: rows.map((p) => ({
          paidOn: manilaDate(p.paidOn), tenant: t.get(p.tenantId)?.name ?? "", unit: unitLabel(t.get(p.tenantId)?.unit), amount: pesos(p.amountCentavos), method: p.method, reference: p.referenceNumber,
          status: p.status, receipt: p.receiptNumber, reviewed: manilaDate(p.reviewedAt), reason: p.rejectedReason ?? p.reversalReason,
        })),
      };
    }
    case "deposits": {
      const rows = await prisma.depositTransaction.findMany({ where: { accountId, ...(dateIn ? { occurredOn: dateIn } : {}) }, orderBy: { occurredOn: "asc" } });
      const t = await tenantNames(rows.map((r) => r.tenantId));
      return {
        key, title,
        columns: [
          { key: "date", label: "Date", kind: "date" }, { key: "tenant", label: "Tenant", kind: "text", width: 22 }, { key: "unit", label: "Property – unit", kind: "text", width: 26 },
          { key: "fund", label: "Fund", kind: "text" }, { key: "kind", label: "Kind", kind: "text" }, { key: "amount", label: "Amount (₱)", kind: "pesos" },
          { key: "method", label: "Method", kind: "text" }, { key: "reference", label: "Reference", kind: "text" }, { key: "reason", label: "Reason", kind: "text", width: 28 },
        ],
        rows: rows.map((d) => ({ date: manilaDate(d.occurredOn), tenant: t.get(d.tenantId)?.name ?? "", unit: unitLabel(t.get(d.tenantId)?.unit), fund: d.fund, kind: d.kind, amount: pesos(d.amountCentavos), method: d.method, reference: d.reference, reason: d.reason })),
      };
    }
    case "expenses": {
      const rows = await prisma.expense.findMany({ where: { accountId, ...(dateIn ? { incurredOn: dateIn } : {}) }, orderBy: { incurredOn: "asc" } });
      const props = await propertyNames();
      return {
        key, title,
        columns: [
          { key: "date", label: "Date", kind: "date" }, { key: "property", label: "Property", kind: "text", width: 22 }, { key: "category", label: "Category", kind: "text", width: 18 },
          { key: "description", label: "Description", kind: "text", width: 34 }, { key: "vendor", label: "Vendor", kind: "text", width: 18 }, { key: "amount", label: "Amount (₱)", kind: "pesos" },
          { key: "status", label: "Status", kind: "text" }, { key: "paidOn", label: "Paid on", kind: "date" }, { key: "method", label: "Method", kind: "text" }, { key: "reference", label: "Reference", kind: "text" },
          { key: "voidReason", label: "Void reason", kind: "text", width: 24 },
        ],
        rows: rows.map((e) => ({ date: manilaDate(e.incurredOn), property: props.get(e.propertyId) ?? "", category: e.category, description: e.description, vendor: e.vendor, amount: pesos(e.amountCentavos), status: e.status, paidOn: manilaDate(e.paidOn), method: e.method, reference: e.referenceNumber, voidReason: e.voidReason })),
      };
    }
    case "pettycash": {
      const rows = await prisma.pettyCashTransaction.findMany({ where: { accountId, ...(dateIn ? { occurredOn: dateIn } : {}) }, orderBy: { occurredOn: "asc" } });
      const props = await propertyNames();
      return {
        key, title,
        columns: [
          { key: "date", label: "Date", kind: "date" }, { key: "property", label: "Property", kind: "text", width: 22 }, { key: "kind", label: "Kind", kind: "text" },
          { key: "category", label: "Category", kind: "text" }, { key: "description", label: "Description", kind: "text", width: 34 }, { key: "amount", label: "Amount (₱)", kind: "pesos" }, { key: "reference", label: "Reference", kind: "text" },
        ],
        rows: rows.map((p) => ({ date: manilaDate(p.occurredOn), property: props.get(p.propertyId) ?? "", kind: p.kind, category: p.category, description: p.description, amount: pesos(p.amountCentavos), reference: p.reference })),
      };
    }
    case "utilities": {
      const rows = await prisma.utilityBill.findMany({ where: { accountId, ...(monthIn ? { billingMonth: monthIn } : {}) }, orderBy: [{ billingMonth: "asc" }] });
      const props = await propertyNames();
      return {
        key, title,
        columns: [
          { key: "month", label: "Billing month", kind: "text" }, { key: "property", label: "Property", kind: "text", width: 22 }, { key: "utility", label: "Utility", kind: "text" },
          { key: "scope", label: "Scope", kind: "text" }, { key: "account", label: "Account no.", kind: "text" }, { key: "consumption", label: "Consumption", kind: "number" },
          { key: "unit", label: "Unit", kind: "text" }, { key: "amount", label: "Amount (₱)", kind: "pesos" }, { key: "due", label: "Due date", kind: "date" }, { key: "status", label: "Status", kind: "text" },
        ],
        rows: rows.map((u) => ({ month: u.billingMonth, property: props.get(u.propertyId) ?? "", utility: u.utility, scope: u.scope, account: u.accountNumber, consumption: u.consumption == null ? null : Number(u.consumption), unit: u.consumptionUnit, amount: pesos(u.amountCentavos), due: manilaDate(u.dueDate), status: u.status })),
      };
    }
    case "maintenance": {
      const rows = await prisma.maintenanceRequest.findMany({
        where: { OR: [{ accountId }, { tenant: { unit: { property: { accountId } } } }], ...(dateIn ? { createdAt: dateIn } : {}) },
        include: { tenant: { include: { unit: { include: { property: true } } } } },
        orderBy: { createdAt: "asc" },
      });
      const props = await propertyNames();
      return {
        key, title,
        columns: [
          { key: "created", label: "Submitted", kind: "date" }, { key: "title", label: "Title", kind: "text", width: 26 }, { key: "description", label: "Description", kind: "text", width: 40 },
          { key: "where", label: "Property – unit", kind: "text", width: 26 }, { key: "tenant", label: "Tenant", kind: "text", width: 20 }, { key: "priority", label: "Urgency", kind: "text" },
          { key: "status", label: "Status", kind: "text" }, { key: "category", label: "Category", kind: "text" }, { key: "resolved", label: "Completed", kind: "date" }, { key: "closed", label: "Closed", kind: "date" },
        ],
        rows: rows.map((m) => ({
          created: manilaDate(m.createdAt), title: m.title, description: m.description, where: m.tenant ? unitLabel(m.tenant.unit) : props.get(m.propertyId ?? "") ?? "", tenant: m.tenant?.name ?? "",
          priority: m.priority, status: m.status, category: m.category, resolved: manilaDate(m.resolvedAt), closed: manilaDate(m.closedAt),
        })),
      };
    }
    case "messages": {
      const rows = await prisma.messageLog.findMany({ where: { accountId, ...(dateIn ? { createdAt: dateIn } : {}) }, orderBy: { createdAt: "asc" }, take: 50_000 });
      return {
        key, title,
        columns: [
          { key: "date", label: "Date", kind: "date" }, { key: "channel", label: "Channel", kind: "text" }, { key: "category", label: "Type", kind: "text" },
          { key: "to", label: "To", kind: "text", width: 26 }, { key: "name", label: "Recipient", kind: "text", width: 20 }, { key: "subject", label: "Subject", kind: "text", width: 34 },
          { key: "status", label: "Status", kind: "text" }, { key: "error", label: "Error", kind: "text", width: 24 },
        ],
        rows: rows.map((m) => ({ date: manilaDate(m.createdAt), channel: m.channel, category: m.category, to: m.to, name: m.recipientName, subject: m.subject, status: m.status, error: m.error })),
      };
    }
    case "contracts": {
      const rows = await prisma.contract.findMany({
        where: { accountId, ...(dateIn ? { createdAt: dateIn } : {}) },
        include: { tenant: { include: { unit: { include: { property: true } } } } },
        orderBy: { createdAt: "asc" },
      });
      return {
        key, title,
        columns: [
          { key: "created", label: "Created", kind: "date" }, { key: "title", label: "Title", kind: "text", width: 30 }, { key: "tenant", label: "Tenant", kind: "text", width: 22 },
          { key: "unit", label: "Property – unit", kind: "text", width: 26 }, { key: "status", label: "Status", kind: "text" }, { key: "start", label: "Start", kind: "date" }, { key: "end", label: "End", kind: "date" },
          { key: "rent", label: "Monthly rent (₱)", kind: "pesos" }, { key: "deposit", label: "Deposit (₱)", kind: "pesos" }, { key: "ownerSigned", label: "Owner signed", kind: "date" }, { key: "tenantSigned", label: "Tenant signed", kind: "date" },
        ],
        rows: rows.map((c) => ({
          created: manilaDate(c.createdAt), title: c.title, tenant: c.tenant.name, unit: unitLabel(c.tenant.unit), status: c.status, start: manilaDate(c.startDate), end: manilaDate(c.endDate),
          rent: c.monthlyRent, deposit: c.deposit, ownerSigned: manilaDate(c.ownerSignedAt), tenantSigned: manilaDate(c.tenantSignedAt),
        })),
      };
    }
  }
}

/** This month (Manila time) and the years offered in the export picker, newest first. */
export function exportPickerOptions(accountCreatedAt: Date | null | undefined): { thisMonth: string; years: string[] } {
  const now = new Date(Date.now() + 8 * 3600_000);
  const firstYear = Math.min(now.getUTCFullYear(), (accountCreatedAt ?? now).getUTCFullYear() - 1);
  const years: string[] = [];
  for (let y = now.getUTCFullYear(); y >= firstYear; y--) years.push(String(y));
  return { thisMonth: now.toISOString().slice(0, 7), years };
}
