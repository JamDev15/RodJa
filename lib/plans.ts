import { prisma } from "@/lib/prisma";

import { BASIC, PRO, TRIAL_DAYS as TRIAL, planForTenants } from "@/lib/pricing";
import { customDetails } from "@/lib/custom-plan-details";

/**
 * TenantHub sells two plans, both with every feature and a 3-day free trial:
 * Basic (₱1,500/month, up to 50 tenants) and Pro (₱3,500/month, 51 and up).
 * Accounts that subscribed to the older ₱499 plan keep it (it's no longer
 * sold) and keep paying ₱499.
 */
export const SUBSCRIPTION_PRICE = BASIC.price;
export const TRIAL_DAYS = TRIAL;
export const PLAN_NAME = BASIC.name;

export const ALL_FEATURES = { smsReminders: true, paymentProof: true, publicListings: true, maintenance: true, contracts: true, invoices: true, automations: true };

const DEFAULT_PLANS = [
  { name: "Free", price: 0, maxUnits: 3, maxTenants: 20, maxProperties: 1, features: { smsReminders: false, paymentProof: false, publicListings: false, maintenance: false } },
  { name: BASIC.name, price: BASIC.price, maxUnits: -1, maxTenants: BASIC.maxTenants, maxProperties: -1, features: ALL_FEATURES },
  { name: PRO.name, price: PRO.price, maxUnits: -1, maxTenants: PRO.maxTenants, maxProperties: -1, features: ALL_FEATURES },
];

/** A sellable plan by name (Basic or Pro), creating the default rows on a fresh database. */
export async function getPlanByName(name: string) {
  const find = () => prisma.plan.findFirst({ where: { name, isActive: true, price: { gt: 0 } }, orderBy: { createdAt: "desc" } });
  let plan = await find();
  if (!plan) {
    await prisma.plan.createMany({ data: DEFAULT_PLANS.filter((p) => p.name === name), skipDuplicates: true });
    plan = await find();
  }
  if (!plan) throw new Error(`Plan ${name} missing`);
  return plan;
}

/** The plan new sign-ups start their trial on: Basic. */
export async function getSubscriptionPlan() {
  return getPlanByName(PLAN_NAME);
}

/**
 * Basic allows up to 50 tenants. Returns null when one more tenant fits, or
 * a message asking to upgrade. Never blocks legacy or unlimited plans.
 */
export async function tenantLimitMessage(accountId: string): Promise<string | null> {
  const account = await prisma.account.findUnique({ where: { id: accountId }, select: { lifetimeAccess: true, plan: { select: { maxTenants: true, name: true, price: true, features: true } } } });
  const custom = customDetails(account?.plan);
  // Only the new Basic plan and custom plans are capped; older plans keep the behavior they had.
  if (!account || account.lifetimeAccess || account.plan.maxTenants < 0 || (account.plan.price !== BASIC.price && !custom)) return null;
  const count = await prisma.tenant.count({ where: { isActive: true, deletedAt: null, unit: { property: { accountId } } } });
  if (count < account.plan.maxTenants) return null;
  if (custom) return `Your custom plan includes up to ${account.plan.maxTenants} tenants. Email support@tenant-hub.app to raise the limit.`;
  return `Your ${account.plan.name} plan includes up to ${account.plan.maxTenants} tenants. Upgrade to Pro (${PRO_LABEL}) in Settings › Billing & plan to add more.`;
}
const PRO_LABEL = `₱${PRO.price.toLocaleString("en-PH")}/month, 51 tenants and up`;

/** An account is "in trial" until it has made its first approved payment. */
export async function hasEverPaid(accountId: string): Promise<boolean> {
  const paid = await prisma.billingRecord.findFirst({ where: { accountId, status: "paid" }, select: { id: true } });
  return !!paid;
}

/** The plan an account should pay for: its own custom plan, else Basic up to 50 active tenants, Pro above. */
export async function planForAccount(accountId: string) {
  const account = await prisma.account.findUnique({ where: { id: accountId }, select: { plan: true } });
  if (account && customDetails(account.plan)) return account.plan;
  const count = await prisma.tenant.count({ where: { isActive: true, deletedAt: null, unit: { property: { accountId } } } });
  return getPlanByName(planForTenants(count).name);
}
