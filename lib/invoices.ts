import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import type { Account, Invoice, MonthlyLedger, Payment, Property, Tenant, Unit } from "@prisma/client";
import { buildInvoicePdf } from "@/lib/pdf";
import { APP_URL, sendInvoiceEmail, sendOwnerDocumentCopy } from "@/lib/email";
import { logMessage } from "@/lib/message-log";
import { dueDateForMonth } from "@/lib/due-dates";
import { getMonthLabel } from "@/lib/utils";
import { rentPeriod } from "@/lib/rent-period";
import type { PayKind } from "@/lib/payment-bills";

/** "Nov 2 – Dec 1, 2026": the rent period a bill/payment for `month` covers, from the move-in day. */
export function billingPeriodLabel(account: Pick<Account, "rentPaidAfterUse">, tenant: Pick<Tenant, "moveInDate">, month: string | null): string | null {
  if (!month) return null;
  return rentPeriod(tenant.moveInDate, month, account.rentPaidAfterUse)?.label ?? getMonthLabel(month);
}

export type InvoiceItem = { label: string; amount: number };
type TenantFull = Tenant & { unit: Unit & { property: Property } };

const BILLS = [
  { key: "rent", label: "Rent" },
  { key: "electric", label: "Electricity" },
  { key: "water", label: "Water" },
  { key: "other", label: "Other" },
] as const;

function bill(ledger: MonthlyLedger, key: (typeof BILLS)[number]["key"]) {
  const billed = (ledger as any)[`${key}Amount`] as number | null;
  const paidAmt = (ledger as any)[`${key}PaidAmount`] as number | null;
  const paid = (ledger as any)[`${key}Paid`] as boolean;
  const label = key === "other" ? ledger.otherLabel || "Other charges" : BILLS.find((b) => b.key === key)!.label;
  const balance = !billed ? 0 : paidAmt != null ? Math.max(0, billed - paidAmt) : paid ? 0 : billed;
  const settled = !!billed && balance === 0;
  return { billed: billed ?? 0, paidAmt, label, balance, settled };
}

/** Every bill on a ledger month with what's left on it (for "this month's bills" cards). */
export function ledgerLines(ledger: MonthlyLedger): { label: string; amount: number; balance: number; settled: boolean }[] {
  return BILLS.map(({ key }) => bill(ledger, key))
    .filter((b) => b.billed > 0)
    .map((b) => ({ label: b.label, amount: b.billed, balance: b.balance, settled: b.settled }));
}

/** What's still owed on a ledger month, line by line. */
export function invoiceItemsFromLedger(ledger: MonthlyLedger): InvoiceItem[] {
  return unpaidLines(ledger).map(({ label, amount }) => ({ label, amount }));
}

/** The same lines with the bill each belongs to (a carried balance counts as "other"). */
export function unpaidLines(ledger: MonthlyLedger): (InvoiceItem & { kind: PayKind })[] {
  const items: (InvoiceItem & { kind: PayKind })[] = [];
  for (const { key } of BILLS) {
    const b = bill(ledger, key);
    if (b.balance > 0) items.push({ kind: key, label: b.paidAmt ? `${b.label} (balance)` : b.label, amount: b.balance });
  }
  if (ledger.balance > 0 && !ledger.balancePaid) items.push({ kind: "other", label: "Previous unpaid balance", amount: ledger.balance });
  return items;
}

/** Everything that's been paid on a ledger month, line by line. */
export function receiptItemsFromLedger(ledger: MonthlyLedger): InvoiceItem[] {
  const items: InvoiceItem[] = [];
  for (const { key } of BILLS) {
    const b = bill(ledger, key);
    const paid = b.paidAmt != null ? Math.min(b.paidAmt, b.billed) : b.settled ? b.billed : 0;
    if (paid > 0) items.push({ label: b.label, amount: paid });
  }
  if (ledger.balance > 0 && ledger.balancePaid) items.push({ label: "Previous balance", amount: ledger.balance });
  return items;
}

/**
 * Bills that went from unpaid to settled between two snapshots of the same
 * ledger month — exactly what a "mark paid" just covered, so the automatic
 * receipt lists only that, not everything paid earlier in the month.
 */
export function newlySettledItems(before: MonthlyLedger | null, after: MonthlyLedger): InvoiceItem[] {
  const items: InvoiceItem[] = [];
  for (const { key } of BILLS) {
    const was = before ? bill(before, key).settled : false;
    const now = bill(after, key);
    if (!was && now.settled) items.push({ label: now.label, amount: now.paidAmt != null ? Math.min(now.paidAmt, now.billed) : now.billed });
  }
  const balanceWas = before ? before.balancePaid : false;
  if (!balanceWas && after.balancePaid && after.balance > 0) items.push({ label: "Previous balance", amount: after.balance });
  return items;
}

export function receiptItemsFromPayment(p: Payment, periodLabel?: string | null): InvoiceItem[] {
  const items: InvoiceItem[] = [];
  if (p.rentAmount) items.push({ label: "Rent", amount: p.rentAmount });
  if (p.electricAmount) items.push({ label: "Electricity", amount: p.electricAmount });
  if (p.waterAmount) items.push({ label: "Water", amount: p.waterAmount });
  const itemized = items.reduce((s, i) => s + i.amount, 0);
  if (items.length === 0 || Math.abs(itemized - p.amount) > 0.009) {
    // Breakdown missing or doesn't add up: show the payment as one line.
    return [{ label: periodLabel ? `Payment for ${periodLabel}` : `Payment for ${getMonthLabel(p.month)}`, amount: p.amount }];
  }
  return items;
}

/**
 * Next number after the highest one already used for this account and type.
 * (Counting rows went wrong once a tenant's documents were deleted: the count
 * fell back onto a number that still existed, every retry hit the same one
 * and no invoice could be issued.) `bump` moves past numbers taken by other
 * staff issuing at the same moment.
 */
export async function nextNumber(accountId: string, type: "invoice" | "receipt", bump = 0): Promise<string> {
  const prefix = type === "invoice" ? "INV" : "RCPT";
  const rows = await prisma.invoice.findMany({ where: { accountId, number: { startsWith: `${prefix}-` } }, select: { number: true } });
  let max = 0;
  for (const r of rows) {
    const n = Number(r.number.slice(prefix.length + 1));
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${prefix}-${String(max + 1 + bump).padStart(5, "0")}`;
}

export function docUrl(token: string): string {
  return `${APP_URL}/docs/${token}`;
}

export async function invoicePdf(inv: Invoice, account: Account, tenant: TenantFull): Promise<Buffer> {
  return buildInvoicePdf({
    type: inv.type as "invoice" | "receipt",
    number: inv.number,
    issuedAt: inv.createdAt,
    dueDate: inv.dueDate,
    periodLabel: billingPeriodLabel(account, tenant, inv.month),
    items: (inv.items as InvoiceItem[]) ?? [],
    total: inv.total,
    notes: inv.notes,
    businessName: account.name,
    ownerName: account.ownerName,
    ownerEmail: account.email,
    ownerPhone: account.phone,
    gcash: account.gcashNumber,
    maya: account.mayaNumber,
    bankDetails: account.bankDetails,
    tenantName: tenant.name,
    tenantEmail: tenant.email,
    tenantPhone: tenant.phone,
    propertyName: tenant.unit.property.name,
    unitNumber: tenant.unit.unitNumber,
  });
}

export interface IssueOptions {
  account: Account;
  tenant: TenantFull;
  type: "invoice" | "receipt";
  items: InvoiceItem[];
  month: string | null;
  ledgerId?: string | null;
  paymentId?: string | null;
  notes?: string | null;
}

/**
 * Creates the invoice/receipt record (sequential number per account), emails
 * the tenant the PDF plus a view link, and posts it to their portal.
 */
export async function issueDocument(opts: IssueOptions): Promise<{ invoice: Invoice; emailed: boolean }> {
  const total = Math.round(opts.items.reduce((s, i) => s + i.amount, 0) * 100) / 100;
  const dueDate = opts.type === "invoice" && opts.month ? dueDateForMonth(opts.month, opts.tenant.dueDay) : null;

  let invoice: Invoice | null = null;
  for (let attempt = 0; attempt < 8 && !invoice; attempt++) {
    try {
      invoice = await prisma.invoice.create({
        data: {
          accountId: opts.account.id,
          tenantId: opts.tenant.id,
          ledgerId: opts.ledgerId ?? null,
          paymentId: opts.paymentId ?? null,
          type: opts.type,
          number: await nextNumber(opts.account.id, opts.type, attempt),
          month: opts.month,
          items: opts.items,
          total,
          dueDate,
          notes: opts.notes ?? null,
          token: crypto.randomBytes(24).toString("base64url"),
        },
      });
    } catch (err: any) {
      if (err?.code !== "P2002") throw err; // number taken by a concurrent issue — retry
    }
  }
  if (!invoice) throw new Error("Could not allocate an invoice number");

  const log = {
    accountId: opts.account.id,
    tenantId: opts.tenant.id,
    recipientType: "tenant" as const,
    recipientName: opts.tenant.name,
    category: opts.type,
  };
  const label = opts.type === "invoice" ? "Invoice" : "Receipt";

  let emailed = false;
  let pdf: Buffer | null = null;
  if (opts.tenant.email) {
    pdf = await invoicePdf(invoice, opts.account, opts.tenant);
    emailed = await sendInvoiceEmail({
      to: opts.tenant.email,
      tenantName: opts.tenant.name,
      ownerName: opts.account.ownerName,
      kind: opts.type,
      number: invoice.number,
      total,
      periodLabel: billingPeriodLabel(opts.account, opts.tenant, opts.month),
      dueDate,
      viewUrl: docUrl(invoice.token),
      pdf,
      gcash: opts.account.gcashNumber,
      maya: opts.account.mayaNumber,
      log,
    });
    if (emailed) invoice = await prisma.invoice.update({ where: { id: invoice.id }, data: { sentAt: new Date() } });
  }

  // Owner's copy (on by default; toggle on the Reminders page).
  if (opts.account.emailOwnerCopies) {
    pdf ??= await invoicePdf(invoice, opts.account, opts.tenant);
    await sendOwnerDocumentCopy({
      to: opts.account.email,
      ownerName: opts.account.ownerName,
      tenantName: opts.tenant.name,
      kind: opts.type,
      number: invoice.number,
      total,
      periodLabel: billingPeriodLabel(opts.account, opts.tenant, opts.month),
      tenantEmailed: emailed,
      tenantPageUrl: `${APP_URL}/dashboard/tenants/${opts.tenant.id}`,
      pdf,
      log: { ...log, recipientType: "owner", recipientName: opts.account.ownerName },
    });
  }

  const money = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", minimumFractionDigits: 0 }).format(total);
  const title = `${label} ${invoice.number} – ${money}`;
  await prisma.notice.create({
    data: {
      tenantId: opts.tenant.id,
      accountId: opts.account.id,
      title,
      content: opts.type === "invoice" ? "A new bill is ready. Open Documents to view or download it." : "Payment received — thank you! Your receipt is in Documents.",
      type: opts.type,
    },
  });
  await logMessage({ ...log, channel: "in_app", to: "Tenant portal", subject: title, body: (opts.items.map((i) => `${i.label}: ${i.amount}`).join("\n")), status: "sent" });

  return { invoice, emailed };
}

/** Auto-receipt hook for ledger "mark paid" edits; no-op if nothing newly settled or the owner turned it off. */
export async function autoReceiptForLedgerChange(before: MonthlyLedger | null, after: MonthlyLedger): Promise<void> {
  try {
    const items = newlySettledItems(before, after);
    if (items.length === 0) return;
    const tenant = await prisma.tenant.findUnique({
      where: { id: after.tenantId },
      include: { unit: { include: { property: { include: { account: true } } } } },
    });
    if (!tenant) return;
    const account = tenant.unit.property.account;
    if (!account.autoSendReceipts) return;
    await issueDocument({ account, tenant, type: "receipt", items, month: after.month, ledgerId: after.id });
  } catch (err) {
    console.error("Auto-receipt failed:", err);
  }
}
