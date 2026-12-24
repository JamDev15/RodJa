import { prisma } from "@/lib/prisma";
import { PLANS, STARTER, TRIAL_DAYS as TRIAL, isStandardPlan, peso, planForTenants } from "@/lib/pricing";
import { customDetails } from "@/lib/custom-plan-details";

/**
 * TenantHub sells the plans in lib/pricing.ts, all with every feature and a
 * 3-day free trial. Accounts on earlier plans (₱499 unlimited, Basic ₱1,500,
 * Pro ₱3,500) keep that plan and price until they switch themselves.
 */
export const TRIAL_DAYS = TRIAL;

export const ALL_FEATURES = { smsReminders: true, paymentProof: true, publicListings: true, maintenance: true, contracts: true, invoices: true, automations: true };

/** Creates any missing standard plan rows. Fixed ids, so running it twice (or at once) is safe. */
export async function ensureStandardPlans(): Promise<void> {
  const ids = PLANS.map((p) => p.id);
  if ((await prisma.plan.count({ where: { id: { in: ids } } })) === ids.length) return;
  await prisma.plan.createMany({
    data: PLANS.map(({ id, name, price, maxTenants }) => ({ id, name, price, maxTenants, maxUnits: -1, maxProperties: -1, features: ALL_FEATURES })),
    skipDuplicates: true,
  });
}

/** A standard plan's row by name. */
export async function getPlanByName(name: string) {
  const plan = PLANS.find((p) => p.name === name);
  if (!plan) throw new Error(`Plan ${name} missing`);
  await ensureStandardPlans();
  return prisma.plan.findUniqueOrThrow({ where: { id: plan.id } });
}

/** The plan new sign-ups start their trial on. */
export async function getSubscriptionPlan() {
  return getPlanByName(STARTER.name);
}

/** The earlier Basic plan (₱1,500, up to 50 tenants), which was sold with a limit. */
const isEarlierBasic = (p: { name: string; price: number }) => p.name === "Basic" && p.price === 1500;

/**
 * Returns null when one more tenant fits, or a message asking to upgrade.
 * Never blocks unlimited plans, or earlier plans that were sold without a limit.
 */
export async function tenantLimitMessage(accountId: string): Promise<string | null> {
  const account = await prisma.account.findUnique({ where: { id: accountId }, select: { lifetimeAccess: true, plan: true } });
  if (!account || account.lifetimeAccess || account.plan.maxTenants < 0) return null;
  const { plan } = account;
  const custom = customDetails(plan);
  if (!custom && !isStandardPlan(plan.id) && !isEarlierBasic(plan)) return null;
  const count = await prisma.tenant.count({ where: { isActive: true, deletedAt: null, unit: { property: { accountId } } } });
  if (count < plan.maxTenants) return null;
  if (custom) return `Your custom plan includes up to ${plan.maxTenants} tenants. Email support@tenant-hub.app to raise the limit.`;
  const next = planForTenants(count + 1);
  return `Your ${plan.name} plan includes up to ${plan.maxTenants} tenants. Switch to ${next.name} (${peso(next.price)}/month) in Settings › Billing & plan to add more.`;
}

/** An account is "in trial" until it has made its first approved payment. */
export async function hasEverPaid(accountId: string): Promise<boolean> {
  const paid = await prisma.billingRecord.findFirst({ where: { accountId, status: "paid" }, select: { id: true } });
  return !!paid;
}

/** The plan an account should pay for: its own custom plan, else the one that fits its active tenants. */
export async function planForAccount(accountId: string) {
  const account = await prisma.account.findUnique({ where: { id: accountId }, select: { plan: true } });
  if (account && customDetails(account.plan)) return account.plan;
  const count = await prisma.tenant.count({ where: { isActive: true, deletedAt: null, unit: { property: { accountId } } } });
  return getPlanByName(planForTenants(count).name);
}
