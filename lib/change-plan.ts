import { prisma } from "@/lib/prisma";
import { periodLabelFor } from "@/lib/billing";
import { ensureStandardPlans, hasEverPaid } from "@/lib/plans";
import { isStandardPlan } from "@/lib/pricing";
import { customDetails } from "@/lib/custom-plan-details";
import { findCustomPlan, setBillMonthly } from "@/lib/custom-plan";

export type ChangePlanResult =
  /** applied: already on the new plan. Otherwise it starts once the bill is paid and approved. */
  | { ok: true; applied: boolean }
  | { ok: false; error: string };

const DAY = 86_400_000;

/**
 * A landlord picks another standard plan.
 * - In the free trial, or to a plan that costs the same or less: switches now,
 *   and the unpaid bill moves to the new price. Its due date never changes.
 * - To a dearer plan: the bill asks for the new price and the plan starts once
 *   that's approved. They get at least 3 days, because the billing job pauses
 *   an account when its bill falls due.
 */
export async function changePlan(accountId: string, planId: string, now: Date = new Date()): Promise<ChangePlanResult> {
  const account = await prisma.account.findUnique({ where: { id: accountId }, include: { plan: true } });
  if (!account) return { ok: false, error: "Account not found" };
  if (customDetails(account.plan)) return { ok: false, error: "You're on a custom plan. Email support@tenant-hub.app to change it." };
  if (account.lifetimeAccess) return { ok: false, error: "Your account has lifetime access, so there's no plan to change." };
  await ensureStandardPlans();
  const target = isStandardPlan(planId) ? await prisma.plan.findUnique({ where: { id: planId } }) : null;
  if (!target?.isActive) return { ok: false, error: "Plan not found" };
  if (target.id === account.planId) return { ok: false, error: "Already on this plan" };

  const [tenants, latest, submitted, everPaid] = await Promise.all([
    prisma.tenant.count({ where: { isActive: true, deletedAt: null, unit: { property: { accountId } } } }),
    prisma.billingRecord.findFirst({ where: { accountId, status: { in: ["pending", "overdue", "rejected"] } }, orderBy: { dueDate: "desc" } }),
    prisma.billingRecord.findFirst({ where: { accountId, status: "submitted" }, select: { id: true } }),
    hasEverPaid(accountId),
  ]);
  if (target.maxTenants >= 0 && tenants > target.maxTenants) return { ok: false, error: `${target.name} is for up to ${target.maxTenants} tenants. You have ${tenants}.` };
  if (submitted) return { ok: false, error: "Your last payment is still being reviewed. You can change plans once it's approved." };

  const inTrial = !!account.trialEndsAt && !everPaid;
  const applied = inTrial || target.price <= account.plan.price;
  const customRow = await findCustomPlan(accountId); // an ended custom plan can still have a setup fee on the open bill

  await prisma.$transaction(async (tx) => {
    if (applied) await tx.account.update({ where: { id: accountId }, data: { planId: target.id } });
    if (latest) {
      await setBillMonthly(tx, customRow, latest, target.price);
      if (applied) await tx.billingRecord.update({ where: { id: latest.id }, data: { targetPlanId: null } });
      else {
        const soonest = new Date(now.getTime() + 3 * DAY);
        await tx.billingRecord.update({
          where: { id: latest.id },
          data: { targetPlanId: target.id, status: "pending", referenceNumber: null, proofUrl: null, dueDate: latest.dueDate > soonest ? latest.dueDate : soonest },
        });
      }
    } else if (!applied) {
      await tx.billingRecord.create({
        data: { accountId, amount: target.price, period: periodLabelFor(now), dueDate: new Date(now.getTime() + 3 * DAY), status: "pending", targetPlanId: target.id },
      });
    }
  });
  return { ok: true, applied };
}
