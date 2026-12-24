import type { BillingRecord, Plan, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { addMonths, periodLabelFor } from "@/lib/billing";
import { ALL_FEATURES, getPlanByName } from "@/lib/plans";
import { planForTenants } from "@/lib/pricing";
import { CUSTOM_PLAN_NAME, customDetails, setupFeeOn, type CustomDetails } from "@/lib/custom-plan-details";

export interface CustomPlanInput {
  price: number;
  /** One-time, added to the next bill. 0 for none. */
  setupFee: number;
  /** null = no limit. */
  maxTenants: number | null;
  monthlyTexts: number | null;
  note: string | null;
  /** Also move the bill that's already open to the new price. */
  updateOpenBill: boolean;
}

export type CustomPlanResult = { ok: true } | { ok: false; error: string };

const DAY = 86_400_000;
const money = (n: number) => Math.round(n * 100) / 100;
const activeTenants = (accountId: string) =>
  prisma.tenant.count({ where: { isActive: true, deletedAt: null, unit: { property: { accountId } } } });

/** The account's custom plan row, kept after the plan ends so old invoices still itemise. */
export function findCustomPlan(accountId: string): Promise<Plan | null> {
  return prisma.plan.findFirst({ where: { features: { path: ["custom", "accountId"], equals: accountId } } });
}

const featuresWith = (custom: CustomDetails) => ({ ...ALL_FEATURES, custom }) as unknown as Prisma.InputJsonValue;

/** The bill the billing job looks at next, and any payment still waiting for review. */
async function billsOf(accountId: string): Promise<{ latest: BillingRecord | null; submitted: BillingRecord | null }> {
  const [latest, submitted] = await Promise.all([
    prisma.billingRecord.findFirst({ where: { accountId }, orderBy: { dueDate: "desc" } }),
    prisma.billingRecord.findFirst({ where: { accountId, status: "submitted" } }),
  ]);
  return { latest, submitted };
}

const REVIEW_FIRST = "They've sent a payment that's waiting for review. Approve or reject it in Billing first.";

export async function saveCustomPlan(accountId: string, input: CustomPlanInput, now: Date = new Date()): Promise<CustomPlanResult> {
  const account = await prisma.account.findUnique({ where: { id: accountId }, include: { plan: true } });
  if (!account) return { ok: false, error: "Account not found" };
  if (account.lifetimeAccess) return { ok: false, error: "This account has lifetime access, so it's never billed. Revoke that first." };
  const count = await activeTenants(accountId);
  if (input.maxTenants !== null && count > input.maxTenants) return { ok: false, error: `They already have ${count} active tenants. Set the limit to at least that.` };
  const { latest, submitted } = await billsOf(accountId);
  if (submitted) return { ok: false, error: REVIEW_FIRST };

  const row = await findCustomPlan(accountId);
  const before = customDetails(row);
  const price = money(input.price);
  const fee = money(input.setupFee);
  const details: CustomDetails = {
    accountId,
    monthlyTexts: input.monthlyTexts,
    note: input.note,
    previousPlanId: customDetails(account.plan)?.previousPlanId ?? account.planId,
    bills: { ...before?.bills },
  };

  await prisma.$transaction(async (tx) => {
    if (latest && latest.status !== "paid") {
      const monthly = input.updateOpenBill ? price : money(latest.amount - (setupFeeOn(row, latest)?.setupFee ?? 0));
      // targetPlanId cleared: approving an old upgrade request would otherwise undo this plan.
      await tx.billingRecord.update({ where: { id: latest.id }, data: { amount: money(monthly + fee), targetPlanId: null } });
      if (fee > 0) details.bills[latest.id] = { setupFee: fee, monthly };
      else delete details.bills[latest.id];
    } else if (fee > 0 || !latest) {
      // No open bill to add the fee to, so issue the next one now. Never due
      // in under a week: the billing job pauses an account on its due date.
      const next = latest ? addMonths(latest.dueDate, 1) : account.trialEndsAt;
      const soonest = new Date(now.getTime() + 7 * DAY);
      const dueDate = next && next > soonest ? next : soonest;
      const bill = await tx.billingRecord.create({ data: { accountId, amount: money(price + fee), period: periodLabelFor(dueDate), dueDate, status: "pending" } });
      if (fee > 0) details.bills[bill.id] = { setupFee: fee, monthly: price };
    }

    const data = {
      name: CUSTOM_PLAN_NAME, price, maxUnits: -1, maxProperties: -1, maxTenants: input.maxTenants ?? -1,
      isActive: false, // never offered to anyone else
      features: featuresWith(details),
    };
    const plan = row ? await tx.plan.update({ where: { id: row.id }, data }) : await tx.plan.create({ data });
    await tx.account.update({ where: { id: accountId }, data: { planId: plan.id } });
  });
  return { ok: true };
}

/** Changes the monthly part of an unpaid bill, keeping any setup fee that's on it. */
export async function setBillMonthly(tx: Prisma.TransactionClient, row: Plan | null, bill: BillingRecord, monthly: number): Promise<void> {
  const fee = setupFeeOn(row, bill)?.setupFee ?? 0;
  await tx.billingRecord.update({ where: { id: bill.id }, data: { amount: money(monthly + fee) } });
  const custom = customDetails(row);
  if (row && custom && fee > 0) {
    await tx.plan.update({ where: { id: row.id }, data: { features: featuresWith({ ...custom, bills: { ...custom.bills, [bill.id]: { setupFee: fee, monthly } } }) } });
  }
}

/** Back to the plan they had before. A setup fee still on the open bill stays, since that work was agreed. */
export async function endCustomPlan(accountId: string): Promise<CustomPlanResult> {
  const account = await prisma.account.findUnique({ where: { id: accountId }, include: { plan: true } });
  if (!account) return { ok: false, error: "Account not found" };
  const custom = customDetails(account.plan);
  if (!custom) return { ok: false, error: "This account isn't on a custom plan" };
  const { latest, submitted } = await billsOf(accountId);
  if (submitted) return { ok: false, error: REVIEW_FIRST };

  const count = await activeTenants(accountId);
  let plan = await prisma.plan.findUnique({ where: { id: custom.previousPlanId } });
  if (!plan || plan.price <= 0 || (plan.maxTenants >= 0 && count > plan.maxTenants)) plan = await getPlanByName(planForTenants(count).name);
  const next = plan;

  await prisma.$transaction(async (tx) => {
    if (latest && latest.status !== "paid") {
      await setBillMonthly(tx, account.plan, latest, next.price);
      await tx.billingRecord.update({ where: { id: latest.id }, data: { targetPlanId: null } });
    }
    await tx.account.update({ where: { id: accountId }, data: { planId: next.id } });
  });
  return { ok: true };
}

/** What the admin's Custom plan form needs to open. */
export async function customPlanState(accountId: string) {
  const account = await prisma.account.findUnique({ where: { id: accountId }, include: { plan: true } });
  if (!account) return null;
  const custom = customDetails(account.plan);
  const [{ latest, submitted }, tenants] = await Promise.all([billsOf(accountId), activeTenants(accountId)]);
  const open = latest && latest.status !== "paid" ? latest : null;
  const openFee = open ? setupFeeOn(account.plan, open)?.setupFee ?? 0 : 0;
  return {
    lifetimeAccess: account.lifetimeAccess,
    tenants,
    paymentWaiting: !!submitted,
    plan: { name: account.plan.name, price: account.plan.price },
    custom: custom && {
      price: account.plan.price,
      maxTenants: account.plan.maxTenants < 0 ? null : account.plan.maxTenants,
      monthlyTexts: custom.monthlyTexts,
      note: custom.note,
    },
    openBill: open && { amount: open.amount, setupFee: openFee, monthly: money(open.amount - openFee), dueDate: open.dueDate.toISOString() },
  };
}
export type CustomPlanState = NonNullable<Awaited<ReturnType<typeof customPlanState>>>;
