import { prisma } from "@/lib/prisma";
import { accountsWithFeatureOff } from "@/lib/features";
import { sendPaymentReminder } from "@/lib/email";
import { sendSMS, buildReminderMessage } from "@/lib/sms";
import { logMessage, type LogContext } from "@/lib/message-log";
import { daysBetween, monthKeyOf, shiftMonthKey, dueDateForMonth, toPhDateOnly } from "@/lib/due-dates";
import { copyToHousehold } from "@/lib/household";
import { postBillToRoomChannel } from "@/lib/channels";
import { invoiceItemsFromLedger } from "@/lib/invoices";
import { coversRent, rentIsAutomatic } from "@/lib/payment-bills";
import { formatCurrency } from "@/lib/utils";

function computeTrigger(diff: number, daysBefore: number[], daysAfter: number[]): string | null {
  if (diff === 0) return "due_date";
  if (diff < 0 && daysBefore.includes(-diff)) return `${-diff}days_before`;
  if (diff > 0 && daysAfter.includes(diff)) return `${diff}days_after`;
  return null;
}

export interface ReminderSweepResult {
  sent: number;
  skipped: number;
  failed: number;
}

/**
 * Finds tenants due/overdue on rent per each account's ReminderConfig
 * schedule, sends via whichever channels are enabled, and records a
 * Reminder row per tenant per trigger per day so nobody gets double-sent.
 */
export async function runReminderSweep(now: Date = new Date()): Promise<ReminderSweepResult> {
  const thisMonth = monthKeyOf(now);
  const monthKeys = [shiftMonthKey(thisMonth, -1), thisMonth, shiftMonthKey(thisMonth, 1)];
  const todayStart = toPhDateOnly(now);

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  const configs = await prisma.reminderConfig.findMany({
    where: { enabled: true, OR: [{ smsEnabled: true }, { emailEnabled: true }, { inAppEnabled: true }] },
  });

  // Owners who switched Reminders off in Settings › Features.
  const paused = new Set(await accountsWithFeatureOff("reminders"));

  for (const config of configs) {
    if (paused.has(config.accountId)) continue;
    const account = await prisma.account.findUnique({ where: { id: config.accountId } });
    if (!account || !account.isActive) continue;

    const tenants = await prisma.tenant.findMany({
      where: { isActive: true, unit: { property: { accountId: config.accountId } } },
      include: { unit: true, payments: { where: { month: { in: monthKeys } } }, ledger: { where: { month: { in: monthKeys } } } },
    });

    const daysBefore = Array.isArray(config.daysBefore) ? (config.daysBefore as number[]) : [7, 3, 1];
    const daysAfter = Array.isArray(config.daysAfter) ? (config.daysAfter as number[]) : [1, 3, 7];

    for (const tenant of tenants) {
      let firedForTenant = false;

      for (const monthKey of monthKeys) {
        if (firedForTenant) break;

        // With bills on the Monthly Bill Tracker, remind about each one still
        // unpaid; otherwise only the rent is known.
        const ledger = tenant.ledger.find((l) => l.month === monthKey);
        const items = ledger ? invoiceItemsFromLedger(ledger) : [];
        if (ledger && items.length === 0) continue;
        const rentPayments = tenant.payments.filter((p) => p.month === monthKey && coversRent(p));
        const settled = rentPayments.some((p) => p.status === "approved" || p.status === "waived");
        if (!ledger && settled) continue;
        const payment = rentPayments[0];

        const dueDate = payment?.dueDate ?? dueDateForMonth(monthKey, tenant.dueDay);
        if (!ledger && !payment && !rentIsAutomatic(tenant, dueDate)) continue;
        const diff = daysBetween(now, dueDate);
        const trigger = computeTrigger(diff, daysBefore, daysAfter);
        if (!trigger) continue;

        const alreadySent = await prisma.reminder.findFirst({
          where: { tenantId: tenant.id, trigger, sentAt: { gte: todayStart } },
        });
        if (alreadySent) {
          skipped++;
          firedForTenant = true;
          continue;
        }

        const amount = ledger ? Math.round(items.reduce((s, i) => s + i.amount, 0) * 100) / 100 : payment?.amount ?? tenant.unit.rentAmount;
        const onlyRent = !ledger || (items.length === 1 && items[0].label === "Rent");
        const message = buildReminderMessage(tenant.name, amount, dueDate, trigger, account.ownerName, onlyRent ? "rent" : "unpaid bills", onlyRent ? "" : items.map((i) => `${i.label} ${formatCurrency(i.amount)}`).join(", "));
        const channelsUsed: string[] = [];
        let anySuccess = false;
        const log: LogContext = {
          accountId: config.accountId,
          tenantId: tenant.id,
          recipientType: "tenant",
          recipientName: tenant.name,
          category: "reminder",
        };

        if (config.smsEnabled && tenant.phone) {
          if (await sendSMS(tenant.phone, message, log)) {
            channelsUsed.push("sms");
            anySuccess = true;
          }
        }
        if (config.emailEnabled && tenant.email) {
          const ok = await sendPaymentReminder(
            tenant.email,
            tenant.name,
            amount,
            dueDate,
            account.ownerName,
            account.gcashNumber,
            account.mayaNumber,
            log,
            items
          );
          if (ok) {
            channelsUsed.push("email");
            anySuccess = true;
          }
        }
        // Copies for household members who asked for reminders.
        if (anySuccess || config.smsEnabled || config.emailEnabled) {
          await copyToHousehold(tenant.id, log, {
            sms: config.smsEnabled ? (phone, l) => sendSMS(phone, message, l) : undefined,
            email: config.emailEnabled
              ? (to, l) => sendPaymentReminder(to, tenant.name, amount, dueDate, account.ownerName, account.gcashNumber, account.mayaNumber, l, items)
              : undefined,
          });
        }
        if (config.inAppEnabled) {
          const what = onlyRent ? "Rent" : "Bills";
          const title = trigger === "due_date" ? `${what} due today` : trigger.includes("before") ? `Upcoming ${what.toLowerCase()} due` : `${what} overdue`;
          await prisma.notice.create({
            data: {
              tenantId: tenant.id,
              accountId: config.accountId,
              title,
              content: message,
              type: "reminder",
            },
          });
          await logMessage({ ...log, channel: "in_app", to: "Tenant portal", subject: title, body: message, status: "sent" });
          await postBillToRoomChannel(tenant.id, message);
          channelsUsed.push("in_app");
          anySuccess = true;
        }

        await prisma.reminder.create({
          data: {
            tenantId: tenant.id,
            type: channelsUsed.join(",") || "none",
            trigger,
            message,
            status: anySuccess ? "sent" : "failed",
          },
        });

        if (anySuccess) sent++;
        else failed++;
        firedForTenant = true;
      }

      if (!firedForTenant) skipped++;
    }
  }

  return { sent, skipped, failed };
}
