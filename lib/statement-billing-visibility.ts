import { prisma } from "@/lib/prisma";

/** Admin-managed visibility, independent of property billing and advanced rules. */
export const STATEMENT_BILLING_FEATURE = "statement-billing" as const;

/** An active statement-billed property must remain accessible to manage its receivables. */
export function resolveStatementBillingVisibility(advancedBilling: boolean, activeBilling: boolean, override?: boolean | null) {
  return activeBilling || (override ?? advancedBilling);
}

export async function statementBillingVisibility(accountId: string) {
  const [account, override, active] = await Promise.all([
    prisma.account.findUnique({ where: { id: accountId }, select: { advancedBilling: true } }),
    prisma.accountFeature.findUnique({ where: { accountId_feature: { accountId, feature: STATEMENT_BILLING_FEATURE } }, select: { enabled: true } }),
    prisma.billingProfile.count({ where: { accountId, enabled: true } }),
  ]);
  const activeBilling = active > 0;
  return { visible: !!account && resolveStatementBillingVisibility(account.advancedBilling, activeBilling, override?.enabled), activeBilling };
}
