import { appliesTo } from "@/lib/automation-tenants";
import { prisma } from "@/lib/prisma";
import { statementMonths, statementTenantIds, type StatementMonth } from "@/lib/unified-bills";
import { accountsWithFeatureOff } from "@/lib/features";
import type { Account, Automation, MonthlyLedger, Payment, Property, Tenant, Unit } from "@prisma/client";
import { sendAutomationEmail, APP_URL } from "@/lib/email";
import { sendSMS } from "@/lib/sms";
import { sendPushToAccount } from "@/lib/push";
import { logMessage, type LogContext } from "@/lib/message-log";
import { daysBetween, dueDateForMonth, monthKeyOf, shiftMonthKey, toPhDateOnly } from "@/lib/due-dates";
import { getMonthLabel } from "@/lib/utils";
import { postBillToRoomChannel } from "@/lib/channels";
import { coversRent, rentIsAutomatic } from "@/lib/payment-bills";

import { AUTOMATION_CHANNELS, BILL_NAMES, asBillType, type AutomationChannel, type BillType } from "@/lib/automation-meta";
import { copyToHousehold } from "@/lib/household";
export * from "@/lib/automation-meta";

const peso = (n: number) =>
  new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", minimumFractionDigits: 0 }).format(n);
const longDate = (d: Date) => new Intl.DateTimeFormat("en-PH", { dateStyle: "long", timeZone: "UTC" }).format(d);

export function fillTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key: string) => (key in vars ? vars[key] : match));
}

export type TenantFull = Tenant & {
  unit: Unit & { property: Property };
  ledger: MonthlyLedger[];
  payments: Payment[];
  contracts: { endDate: Date | null }[];
  /** Set for tenants billed with Statements & billing: their bills by billing month. */
  statements?: Map<string, StatementMonth>;
};

/**
 * Loads tenants for reminders, with Statements & billing bills attached for
 * tenants whose property uses it (last, this and next month), so reminders
 * show the right amounts whichever way the property bills.
 */
export async function loadReminderTenants(accountId: string, now: Date): Promise<TenantFull[]> {
  const tenants = (await prisma.tenant.findMany({
    where: { isActive: true, unit: { property: { accountId } } },
    include: tenantInclude(now),
  })) as TenantFull[];
  const onStatements = await statementTenantIds(accountId);
  const ids = tenants.filter((t) => onStatements.has(t.id)).map((t) => t.id);
  if (ids.length) {
    const thisMonth = monthKeyOf(now);
    for (const m of [shiftMonthKey(thisMonth, -1), thisMonth, shiftMonthKey(thisMonth, 1)]) {
      const bills = await statementMonths(ids, m);
      for (const t of tenants) {
        const b = bills.get(t.id);
        if (!b) continue;
        t.statements ??= new Map();
        t.statements.set(m, b);
      }
    }
  }
  return tenants;
}

/** A month's due date: the statement's, for Statements & billing tenants; else the tenant's due day. */
function dueOf(tenant: TenantFull, monthKey: string): Date {
  return tenant.statements?.get(monthKey)?.due ?? dueDateForMonth(monthKey, tenant.dueDay);
}

const stmtKinds = (bill: BillType): Exclude<BillType, "all">[] => (bill === "all" ? ["rent", "electric", "water", "other"] : [bill]);

const unpaidOf = (billed: number | null, paid: number | null, isPaid: boolean) => {
  if (!billed) return 0;
  if (paid != null) return Math.max(0, billed - paid);
  return isPaid ? 0 : billed;
};

/** Unpaid amount of one bill on a tracker month. */
function ledgerBillBalance(l: MonthlyLedger, bill: Exclude<BillType, "all">): number {
  if (bill === "rent") return unpaidOf(l.rentAmount, l.rentPaidAmount, l.rentPaid);
  if (bill === "electric") return unpaidOf(l.electricAmount, l.electricPaidAmount, l.electricPaid);
  if (bill === "water") return unpaidOf(l.waterAmount, l.waterPaidAmount, l.waterPaid);
  return unpaidOf(l.otherAmount, l.otherPaidAmount, l.otherPaid);
}

function ledgerBalance(l: MonthlyLedger): number {
  const bill = unpaidOf;
  return (
    bill(l.rentAmount, l.rentPaidAmount, l.rentPaid) +
    bill(l.electricAmount, l.electricPaidAmount, l.electricPaid) +
    bill(l.waterAmount, l.waterPaidAmount, l.waterPaid) +
    bill(l.otherAmount, l.otherPaidAmount, l.otherPaid) +
    (l.balancePaid ? 0 : l.balance)
  );
}

/**
 * What a tenant still owes for a bill month. The itemized MonthlyLedger is
 * the source of truth when the owner keeps one; otherwise fall back to the
 * Payment record (approved/waived = settled) and finally to the unit's rent.
 */
function billIsSet(tenant: TenantFull, monthKey: string, bill: "electric" | "water" | "other"): boolean {
  if (tenant.statements) return (tenant.statements.get(monthKey)?.lines[bill].amount ?? 0) > 0;
  const l = tenant.ledger.find((x) => x.month === monthKey);
  if (!l) return false;
  const amount = bill === "electric" ? l.electricAmount : bill === "water" ? l.waterAmount : l.otherAmount;
  return amount != null && amount > 0;
}

export function amountDueFor(tenant: TenantFull, monthKey: string, bill: BillType = "all"): number {
  if (tenant.statements) {
    const sm = tenant.statements.get(monthKey);
    return sm ? Math.round(stmtKinds(bill).reduce((s, k) => s + sm.lines[k].unpaid, 0) * 100) / 100 : 0;
  }
  const ledger = tenant.ledger.find((l) => l.month === monthKey);
  if (ledger) return bill === "all" ? ledgerBalance(ledger) : ledgerBillBalance(ledger, bill);
  // No tracker month yet: only rent is known (from the unit).
  if (bill === "electric" || bill === "water" || bill === "other") return 0;
  const own = tenant.payments.filter((p) => p.month === monthKey && coversRent(p));
  if (own.some((p) => ["approved", "waived"].includes(p.status))) return 0;
  const payment = own[0];
  if (!payment && !rentIsAutomatic(tenant, dueDateForMonth(monthKey, tenant.dueDay))) return 0;
  return payment?.amount ?? tenant.unit.rentAmount;
}

/** Each bill of the month still unpaid, e.g. "Rent ₱3,000, Water bill ₱108". */
export function unpaidBillList(tenant: TenantFull, monthKey: string, bill: BillType = "all"): { label: string; amount: number }[] {
  const ledger = tenant.statements ? undefined : tenant.ledger.find((l) => l.month === monthKey);
  const out = stmtKinds(bill).map((k) => ({
    label: k === "rent" ? "Rent" : k === "electric" ? "Electric bill" : k === "water" ? "Water bill" : ledger?.otherLabel || "Other charges",
    amount: amountDueFor(tenant, monthKey, k),
  }));
  if (bill === "all" && ledger && !ledger.balancePaid) out.push({ label: "Previous balance", amount: ledger.balance });
  return out.filter((i) => i.amount > 0.004);
}

/**
 * Bills still unpaid from tracker months before `monthKey` (up to a year
 * back), so reminders for a new month also carry what wasn't paid before.
 */
export function previousUnpaid(tenant: TenantFull, monthKey: string, bill: BillType = "all"): { total: number; items: { month: string; label: string; amount: number }[] } {
  const items: { month: string; label: string; amount: number }[] = [];
  const kinds: Exclude<BillType, "all">[] = bill === "all" ? ["rent", "electric", "water", "other"] : [bill];
  if (tenant.statements) {
    // Statements & billing: what earlier statements still show as unpaid.
    const sm = tenant.statements.get(monthKey);
    const before = shiftMonthKey(monthKey, -1);
    for (const k of kinds) {
      const amount = sm?.earlier[k] ?? 0;
      if (amount > 0.004) items.push({ month: before, label: k === "other" ? "other charges" : BILL_NAMES[k], amount });
    }
    return { total: Math.round(items.reduce((s, i) => s + i.amount, 0) * 100) / 100, items };
  }
  for (const l of [...tenant.ledger].filter((x) => x.month < monthKey).sort((a, b) => a.month.localeCompare(b.month))) {
    for (const k of kinds) {
      const amount = ledgerBillBalance(l, k);
      if (amount > 0.004) items.push({ month: l.month, label: k === "other" ? l.otherLabel || "other charges" : BILL_NAMES[k], amount });
    }
    if (bill === "all" && !l.balancePaid && l.balance > 0.004) items.push({ month: l.month, label: "carried balance", amount: l.balance });
  }
  return { total: Math.round(items.reduce((s, i) => s + i.amount, 0) * 100) / 100, items };
}

export function leaseEndOf(tenant: TenantFull): Date | null {
  if (tenant.moveOutDate) return tenant.moveOutDate;
  const fromContract = tenant.contracts.map((c) => c.endDate).filter((d): d is Date => !!d);
  if (fromContract.length === 0) return null;
  return fromContract.sort((a, b) => b.getTime() - a.getTime())[0];
}

export interface Match {
  periodKey: string;
  monthKey: string;
  dueDate: Date | null;
  leaseEnd: Date | null;
}

/** Decides whether an automation fires for this tenant today, and for which period. */
export function matchAutomation(automation: Pick<Automation, "trigger" | "offsetDays">, tenant: TenantFull, now: Date): Match | null {
  const thisMonth = monthKeyOf(now);
  const n = automation.offsetDays;

  if (automation.trigger === "day_of_month") {
    const today = toPhDateOnly(now);
    const lastDay = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0)).getUTCDate();
    if (today.getUTCDate() !== Math.min(Math.max(n, 1), lastDay)) return null;
    return { periodKey: `month:${thisMonth}`, monthKey: thisMonth, dueDate: dueDateForMonth(thisMonth, tenant.dueDay), leaseEnd: leaseEndOf(tenant) };
  }

  if (automation.trigger === "lease_end") {
    const end = leaseEndOf(tenant);
    if (!end || daysBetween(now, end) !== -n) return null;
    return { periodKey: `lease:${end.toISOString().slice(0, 10)}`, monthKey: thisMonth, dueDate: null, leaseEnd: end };
  }

  // Repeating overdue reminder: every N days after the latest due date that
  // has passed (this month's, or last month's before this month's comes),
  // for as long as something is unpaid. Older unpaid months ride along as
  // {{previous_unpaid}}, so the tenant gets one reminder, not one per month.
  if (automation.trigger === "every_after_due") {
    const every = Math.max(1, n);
    let monthKey = thisMonth;
    let due = dueOf(tenant, monthKey);
    if (daysBetween(now, due) < 0) {
      monthKey = shiftMonthKey(thisMonth, -1);
      due = dueOf(tenant, monthKey);
    }
    const diff = daysBetween(now, due);
    if (diff <= 0 || diff % every !== 0) return null;
    return { periodKey: `due:${monthKey}:+${diff}`, monthKey, dueDate: due, leaseEnd: leaseEndOf(tenant) };
  }

  // Due-date based triggers: look at last, this, and next month's due date so
  // "3 days before" can reach into next month and "7 days overdue" back into last.
  for (const monthKey of [shiftMonthKey(thisMonth, -1), thisMonth, shiftMonthKey(thisMonth, 1)]) {
    const due = dueOf(tenant, monthKey);
    const diff = daysBetween(now, due); // negative = before due
    const hit =
      (automation.trigger === "before_due" && diff === -n) ||
      (automation.trigger === "on_due" && diff === 0) ||
      (automation.trigger === "after_due" && diff === n);
    if (hit) return { periodKey: `due:${monthKey}`, monthKey, dueDate: due, leaseEnd: leaseEndOf(tenant) };
  }
  return null;
}

export function varsFor(account: Account, tenant: TenantFull, automation: Pick<Automation, "offsetDays"> & { billType?: string }, match: Match): Record<string, string> {
  const bill = asBillType(automation.billType);
  const now = amountDueFor(tenant, match.monthKey, bill);
  const before = previousUnpaid(tenant, match.monthKey, bill);
  const beforeList = before.items.map((i) => `${getMonthLabel(i.month)} ${i.label} ${peso(i.amount)}`).join(", ");
  return {
    previous_unpaid: peso(before.total),
    total_due: peso(now + before.total),
    previous_unpaid_line: before.total > 0 ? `\n\nStill unpaid from before: ${beforeList}. Total to pay now: ${peso(now + before.total)}.` : "",
    tenant_name: tenant.name,
    first_name: tenant.name.split(/\s+/)[0] ?? tenant.name,
    // Nothing billed yet this month but old bills unpaid: say the old amount, not ₱0.
    unpaid_bills: unpaidBillList(tenant, match.monthKey, bill).map((i) => `${i.label} ${peso(i.amount)}`).join(", "),
    amount_due: peso(now > 0.004 ? now : now + before.total),
    bill: BILL_NAMES[bill],
    rent_due: peso(amountDueFor(tenant, match.monthKey, "rent")),
    electric_due: peso(amountDueFor(tenant, match.monthKey, "electric")),
    water_due: peso(amountDueFor(tenant, match.monthKey, "water")),
    rent: peso(tenant.unit.rentAmount),
    due_date: match.dueDate ? longDate(match.dueDate) : "",
    days: String(automation.offsetDays),
    month: getMonthLabel(match.monthKey),
    property: tenant.unit.property.name,
    unit: tenant.unit.unitNumber,
    lease_end: match.leaseEnd ? longDate(match.leaseEnd) : "",
    owner_name: account.ownerName,
    business_name: account.name,
    gcash: account.gcashNumber ?? "",
    maya: account.mayaNumber ?? "",
    portal_link: `${APP_URL}/tenant/login`,
  };
}

export function channelsOf(automation: Pick<Automation, "channels">): AutomationChannel[] {
  const raw = Array.isArray(automation.channels) ? (automation.channels as unknown[]) : [];
  return raw.filter((c): c is AutomationChannel => (AUTOMATION_CHANNELS as readonly string[]).includes(String(c)));
}

/**
 * Reminders about all bills always name each unpaid one, also when the
 * owner's own wording gives only the total.
 */
export function withBillList(automation: Pick<Automation, "message" | "trigger"> & { billType?: string }, body: string, vars: Record<string, string>): string {
  if (asBillType(automation.billType) !== "all" || automation.trigger === "lease_end" || !vars.unpaid_bills?.includes(", ")) return body;
  if (/\{\{\s*(unpaid_bills|rent_due|electric_due|water_due)\s*\}\}/.test(automation.message)) return body;
  if (!/\{\{\s*(amount_due|total_due)\s*\}\}/.test(automation.message)) return body;
  // First, so a long SMS doesn't cut it off.
  return `Not yet paid: ${vars.unpaid_bills}.\n\n${body}`;
}

/** Sends one automation to one tenant (and/or the owner about that tenant). Returns true if anything went out. */
async function deliver(account: Account, tenant: TenantFull, automation: Automation, vars: Record<string, string>): Promise<boolean> {
  const subject = fillTemplate(automation.subject, vars);
  const body = withBillList(automation, fillTemplate(automation.message, vars), vars);
  const channels = channelsOf(automation);
  let any = false;

  if (automation.audience === "tenant" || automation.audience === "both") {
    const log: LogContext = { accountId: account.id, tenantId: tenant.id, recipientType: "tenant", recipientName: tenant.name, category: "automation" };
    if (channels.includes("email") && tenant.email) {
      if (await sendAutomationEmail(tenant.email, subject, body, account.ownerName, log)) any = true;
    }
    if (channels.includes("sms") && tenant.phone) {
      if (await sendSMS(tenant.phone, `${body}`.slice(0, 450), log)) any = true;
    }
    await copyToHousehold(tenant.id, log, {
      email: channels.includes("email") ? (to, l) => sendAutomationEmail(to, subject, body, account.ownerName, l) : undefined,
      sms: channels.includes("sms") ? (phone, l) => sendSMS(phone, `${body}`.slice(0, 450), l) : undefined,
    });
    if (channels.includes("in_app")) {
      await prisma.notice.create({ data: { tenantId: tenant.id, accountId: account.id, title: subject, content: body, type: "reminder" } });
      await logMessage({ ...log, channel: "in_app", to: "Tenant portal", subject, body, status: "sent" });
      if (automation.trigger !== "lease_end") await postBillToRoomChannel(tenant.id, body);
      any = true;
    }
  }

  if (automation.audience === "owner" || automation.audience === "both") {
    const log: LogContext = { accountId: account.id, tenantId: tenant.id, recipientType: "owner", recipientName: account.ownerName, category: "automation" };
    const ownerSubject = automation.audience === "both" ? `[Copy] ${subject} — ${tenant.name}` : subject;
    if (channels.includes("email")) {
      if (await sendAutomationEmail(account.email, ownerSubject, body, "TenantHub", log)) any = true;
    }
    if (channels.includes("push")) {
      const { sent } = await sendPushToAccount(account.id, { title: ownerSubject, body: body.slice(0, 180), url: `/dashboard/tenants/${tenant.id}` }, log);
      if (sent > 0) any = true;
    }
    if (channels.includes("sms") && account.phone) {
      if (await sendSMS(account.phone, `${tenant.name}: ${body}`.slice(0, 450), log)) any = true;
    }
  }
  return any;
}

export interface AutomationSweepResult {
  sent: number;
  skipped: number;
  failed: number;
}

export const tenantInclude = (now: Date) => {
  const thisMonth = monthKeyOf(now);
  const months = [shiftMonthKey(thisMonth, -1), thisMonth, shiftMonthKey(thisMonth, 1)];
  return {
    unit: { include: { property: true } },
    // A year back too, for bills still unpaid from earlier months.
    ledger: { where: { month: { gte: shiftMonthKey(thisMonth, -12), lte: shiftMonthKey(thisMonth, 1) } } },
    payments: { where: { month: { in: months } } },
    contracts: { where: { status: "signed" }, select: { endDate: true } },
  } as const;
};

/**
 * Runs every active automation (optionally only one account's). Each
 * (automation, tenant, period) fires at most once: an AutomationRun row is
 * claimed *before* sending, so overlapping cron/"run now" calls can't double-send.
 */
export async function runAutomationSweep(now: Date = new Date(), onlyAccountId?: string): Promise<AutomationSweepResult> {
  const result: AutomationSweepResult = { sent: 0, skipped: 0, failed: 0 };

  // Owners who switched Automations off in Settings › Features.
  const paused = await accountsWithFeatureOff("automations");
  const automations = await prisma.automation.findMany({
    where: {
      isActive: true,
      account: { isActive: true },
      ...(onlyAccountId ? { accountId: onlyAccountId } : {}),
      ...(paused.length ? { NOT: { accountId: { in: paused } } } : {}),
    },
    include: { account: true },
    orderBy: { accountId: "asc" },
  });

  const tenantsByAccount = new Map<string, TenantFull[]>();
  for (const automation of automations) {
    const account = automation.account;
    if (!tenantsByAccount.has(account.id)) {
      tenantsByAccount.set(account.id, await loadReminderTenants(account.id, now));
    }

    for (const tenant of tenantsByAccount.get(account.id)!) {
      if (!appliesTo(automation.tenantIds, tenant.id)) continue; // set to specific tenants
      const match = matchAutomation(automation, tenant, now);
      if (!match) continue;

      const bill = asBillType(automation.billType);
      // This month's amount plus anything still unpaid from earlier months.
      const earlier = previousUnpaid(tenant, match.monthKey, bill).total;
      const owes = amountDueFor(tenant, match.monthKey, bill) + earlier;
      // Overdue nudges only make sense while something is actually unpaid;
      // the repeating one stops by itself once everything is paid.
      const requireUnpaid = automation.onlyUnpaid || automation.trigger === "after_due" || automation.trigger === "every_after_due";
      // An electricity / water / other reminder needs that bill on the tenant's tracker month (or unpaid from before).
      const billMissing = (bill === "electric" || bill === "water" || bill === "other") && !billIsSet(tenant, match.monthKey, bill) && earlier <= 0;
      if (billMissing || (requireUnpaid && match.dueDate && owes <= 0)) {
        result.skipped++;
        continue;
      }

      let runId: string;
      try {
        const run = await prisma.automationRun.create({
          data: { automationId: automation.id, tenantId: tenant.id, periodKey: match.periodKey, status: "sending" },
        });
        runId = run.id;
      } catch {
        result.skipped++; // already handled for this period
        continue;
      }

      const ok = await deliver(account, tenant, automation, varsFor(account, tenant, automation, match));
      if (ok) {
        await prisma.automationRun.update({ where: { id: runId }, data: { status: "sent" } });
        result.sent++;
      } else {
        // Nothing went out (e.g. tenant has no email and SMS isn't set up) —
        // release the claim so a same-day "Run now" can retry after a fix.
        // The failure itself is already visible in Message History.
        await prisma.automationRun.delete({ where: { id: runId } }).catch(() => {});
        result.failed++;
      }
    }

    await prisma.automation.update({ where: { id: automation.id }, data: { lastRunAt: now } });
  }

  return result;
}

/** Sends one sample of an automation to the owner's own email so they can see how it reads. */
export async function sendAutomationTest(automation: Automation, account: Account): Promise<boolean> {
  const sampleDue = dueDateForMonth(monthKeyOf(new Date()), 5);
  const vars: Record<string, string> = {
    tenant_name: "Juan dela Cruz",
    first_name: "Juan",
    amount_due: peso(5500),
    unpaid_bills: `Rent ${peso(5000)}, Water bill ${peso(500)}`,
    previous_unpaid: peso(2500),
    total_due: peso(8000),
    previous_unpaid_line: `\n\nStill unpaid from before: ${getMonthLabel(shiftMonthKey(monthKeyOf(new Date()), -1))} electric bill ${peso(2500)}. Total to pay now: ${peso(8000)}.`,
    rent: peso(5000),
    due_date: longDate(sampleDue),
    days: String(automation.offsetDays),
    month: getMonthLabel(monthKeyOf(new Date())),
    property: "Sample Apartments",
    unit: "2B",
    lease_end: longDate(new Date(Date.now() + 30 * 86400000)),
    owner_name: account.ownerName,
    business_name: account.name,
    gcash: account.gcashNumber ?? "0917 000 0000",
    maya: account.mayaNumber ?? "",
    portal_link: `${APP_URL}/tenant/login`,
  };
  return sendAutomationEmail(
    account.email,
    `[Test] ${fillTemplate(automation.subject, vars)}`,
    `This is a test of your "${automation.name}" automation, filled with sample data.\n\n---\n\n${fillTemplate(automation.message, vars)}`,
    account.ownerName,
    { accountId: account.id, recipientType: "owner", recipientName: account.ownerName, category: "automation" }
  );
}
