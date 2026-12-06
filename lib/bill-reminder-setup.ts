// One-step setup of bill reminders as automations: for each bill (rent,
// electricity, water) a reminder N days before the due date, one on the due
// date, and optionally one every N days after it until paid. Every reminder
// also lists bills still unpaid from earlier months. Re-running updates the
// same automations instead of adding duplicates.

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ownTenantIds } from "@/lib/automation-tenants";
import type { AutomationChannel } from "@/lib/automation-meta";

export type ReminderBill = "rent" | "electric" | "water";
export const REMINDER_BILLS: ReminderBill[] = ["rent", "electric", "water"];
const NAME: Record<ReminderBill, string> = { rent: "Rent", electric: "Electric bill", water: "Water bill" };
const LOWER: Record<ReminderBill, string> = { rent: "rent", electric: "electric bill", water: "water bill" };

export interface BillReminderSetup {
  bills: ReminderBill[];
  /** 0 = no "before" reminder */
  daysBefore: number;
  onDue: boolean;
  /** 0 = no overdue reminder; otherwise repeat every N days until paid */
  daysAfter: number;
  channels: AutomationChannel[];
  /** Also email/push the owner. */
  alsoOwner: boolean;
  tenantIds: string[] | null;
  /** Turn off the built-in reminder schedules so tenants don't get two. */
  turnOffBuiltIn: boolean;
}

const PAY = "\n\nYou can pay via GCash {{gcash}} and upload your proof here: {{portal_link}}\n\nSalamat po!";

function rules(b: ReminderBill, s: BillReminderSetup) {
  const n = NAME[b], l = LOWER[b];
  const out: { name: string; trigger: string; offsetDays: number; subject: string; message: string }[] = [];
  if (s.daysBefore > 0) out.push({
    name: `${n} — ${s.daysBefore} day${s.daysBefore === 1 ? "" : "s"} before due`,
    trigger: "before_due", offsetDays: s.daysBefore,
    subject: `${n} reminder: {{amount_due}} due on {{due_date}}`,
    message: `Hi {{first_name}}! Friendly reminder that your ${l} of {{amount_due}} is due on {{due_date}}.{{previous_unpaid_line}}${PAY}`,
  });
  if (s.onDue) out.push({
    name: `${n} — due today`,
    trigger: "on_due", offsetDays: 0,
    subject: `${n} due today: {{amount_due}}`,
    message: `Hi {{first_name}}! Your ${l} of {{amount_due}} is due today ({{due_date}}).{{previous_unpaid_line}}${PAY}`,
  });
  if (s.daysAfter > 0) out.push({
    name: `${n} — every ${s.daysAfter} day${s.daysAfter === 1 ? "" : "s"} overdue until paid`,
    trigger: "every_after_due", offsetDays: s.daysAfter,
    subject: `${n} overdue: {{total_due}} unpaid`,
    message: `Hi {{first_name}}, your ${l} of {{amount_due}} was due on {{due_date}} and is still unpaid.{{previous_unpaid_line}} Please settle it as soon as you can.${PAY}`,
  });
  return out;
}

export async function setupBillReminders(accountId: string, s: BillReminderSetup) {
  if (s.bills.length === 0) throw new Error("Pick at least one bill");
  if (s.daysBefore <= 0 && !s.onDue && s.daysAfter <= 0) throw new Error("Pick when to remind: before the due date, on it, or after");
  if (s.channels.length === 0) throw new Error("Pick at least one way to send");
  const ids = await ownTenantIds(accountId, s.tenantIds);
  if (Array.isArray(ids) && ids.length === 0) throw new Error("Pick at least one of your tenants");

  const saved: string[] = [];
  for (const bill of s.bills) {
    // Overdue reminders now repeat until paid: retire this bill's older
    // one-time and repeating overdue reminders so tenants don't get two.
    if (s.daysAfter > 0) {
      await prisma.automation.updateMany({
        where: { accountId, billType: bill, trigger: { in: ["after_due", "every_after_due"] }, name: { startsWith: `${NAME[bill]} — ` }, isActive: true },
        data: { isActive: false },
      });
    }
    for (const r of rules(bill, s)) {
      const data = {
        name: r.name, trigger: r.trigger, offsetDays: r.offsetDays, subject: r.subject, message: r.message,
        audience: s.alsoOwner ? "both" : "tenant", channels: s.alsoOwner ? [...s.channels, "push"] : s.channels,
        billType: bill, onlyUnpaid: true, isActive: true,
        tenantIds: ids === undefined ? Prisma.DbNull : ids,
      };
      const existing = await prisma.automation.findFirst({ where: { accountId, name: r.name } });
      if (existing) await prisma.automation.update({ where: { id: existing.id }, data });
      else await prisma.automation.create({ data: { accountId, ...data } });
      saved.push(r.name);
    }
  }
  if (s.turnOffBuiltIn) {
    await prisma.reminderConfig.upsert({
      where: { accountId },
      update: { enabled: false, billRemindersEnabled: false },
      create: { accountId, enabled: false, billRemindersEnabled: false },
    });
  }
  return { saved };
}
