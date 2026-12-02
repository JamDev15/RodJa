// Platform admin: give an account paid access by hand, e.g. after a GCash
// deposit or cash payment received outside the app.
//
// It works through the normal billing records, so the daily billing job
// treats it exactly like an approved payment: the account stays open until
// the paid-through date, then the next bill is created as usual.

import { prisma } from "@/lib/prisma";
import { addMonths, periodLabelFor } from "@/lib/billing";
import { planForAccount } from "@/lib/plans";

const UNPAID = ["pending", "submitted", "overdue"];

/** The date an account is paid through (null if it has never paid). */
export async function paidThrough(accountId: string): Promise<Date | null> {
  const lastPaid = await prisma.billingRecord.findFirst({ where: { accountId, status: "paid" }, orderBy: { dueDate: "desc" } });
  return lastPaid ? addMonths(lastPaid.dueDate, 1) : null;
}

export interface GrantInput {
  months: number;
  /** Amount received, in pesos (0 for a free month). */
  amount: number;
  note?: string | null;
}

export type GrantResult = { ok: true; paidUntil: Date; records: number } | { ok: false; error: string };

export async function grantAccess(accountId: string, input: GrantInput, now: Date = new Date()): Promise<GrantResult> {
  const months = Math.trunc(input.months);
  if (!Number.isFinite(months) || months < 1 || months > 24) return { ok: false, error: "Choose between 1 and 24 months" };
  if (!Number.isFinite(input.amount) || input.amount < 0) return { ok: false, error: "Enter the amount received (0 or more)" };
  const note = (input.note ?? "").trim().slice(0, 120);

  const account = await prisma.account.findUnique({ where: { id: accountId }, include: { plan: true } });
  if (!account) return { ok: false, error: "Account not found" };
  if (account.lifetimeAccess) return { ok: false, error: "This account already has lifetime access" };

  // Starts today (1 month = until the same day next month), or after the
  // date they're already paid through if that's later.
  const through = await paidThrough(accountId);
  const start = through && through > now ? through : now;

  // Older free-plan accounts move onto the paid plan that fits them, so the
  // billing job (not the free-trial job) looks after them from now on.
  const planId = account.plan.price > 0 ? account.planId : (await planForAccount(accountId)).id;

  const per = Math.round((input.amount / months) * 100) / 100;
  const reference = `Granted by admin${note ? `: ${note}` : ""}`;
  const openBill = await prisma.billingRecord.findFirst({ where: { accountId, status: { in: UNPAID } }, orderBy: { dueDate: "desc" } });

  await prisma.$transaction(async (tx) => {
    for (let i = 0; i < months; i++) {
      const dueDate = addMonths(start, i);
      const data = { amount: per, period: periodLabelFor(dueDate), dueDate, status: "paid", paidAt: now, referenceNumber: reference };
      // The bill they owe now is settled by this payment rather than left open beside it.
      if (i === 0 && openBill) await tx.billingRecord.update({ where: { id: openBill.id }, data: { ...data, targetPlanId: null } });
      else await tx.billingRecord.create({ data: { accountId, ...data } });
    }
    await tx.account.update({
      where: { id: accountId },
      data: { isActive: true, planId, leadStatus: "converted", ...(account.plan.price > 0 ? {} : { trialEndsAt: null }) },
    });
  });
  const { exitWorkflowsOnConversion } = await import("@/lib/workflows");
  await exitWorkflowsOnConversion(accountId).catch(() => undefined);

  return { ok: true, paidUntil: addMonths(start, months), records: months };
}
