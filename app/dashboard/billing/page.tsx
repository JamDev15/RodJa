import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatCurrency, formatDate } from "@/lib/utils";
import { daysBetween } from "@/lib/due-dates";
import { Badge } from "@/components/ui/badge";
import { CheckCircle } from "lucide-react";
import { BillingPayForm } from "./billing-pay-form";
import { UpgradeButton } from "./upgrade-button";
import { BASIC, PRO, peso } from "@/lib/pricing";
import { customDetails, setupFeeOn } from "@/lib/custom-plan-details";

const EVERY_FEATURE = [
  "Every feature: contracts, statements, channels, automations",
  "Unlimited properties and units",
  "Invoices & automatic receipts",
  "Payment methods with QR codes",
  "Household logins, activity history, exports",
];
const PLAN_FEATURES: Record<string, string[]> = {
  [BASIC.name]: [`Up to ${BASIC.maxTenants} tenants`, ...EVERY_FEATURE],
  [PRO.name]: [`${BASIC.maxTenants + 1} tenants and up, no limit`, ...EVERY_FEATURE],
};

export default async function BillingPage() {
  const session = await auth();
  const accountId = (session?.user as any)?.accountId;

  const [account, plans] = await Promise.all([
    prisma.account.findUnique({
      where: { id: accountId },
      include: { plan: true, billingRecords: { orderBy: { createdAt: "desc" }, take: 6 } },
    }),
    prisma.plan.findMany({ where: { isActive: true, price: { gt: 0 } }, orderBy: { price: "asc" } }),
  ]);

  const everPaid = account?.billingRecords.some((b) => b.status === "paid") ?? false;
  const inTrial = !!account?.trialEndsAt && !everPaid && !account?.lifetimeAccess;
  const trialDaysLeft = inTrial && account?.trialEndsAt ? daysBetween(account.trialEndsAt, new Date()) : null;

  const stats = await prisma.$transaction([
    prisma.property.count({ where: { accountId } }),
    prisma.unit.count({ where: { property: { accountId }, removedAt: null } }),
    prisma.tenant.count({ where: { isActive: true, deletedAt: null, unit: { property: { accountId } } } }),
  ]);

  const [propCount, unitCount, tenantCount] = stats;

  const currentBill = account?.billingRecords.find((b) => ["pending", "submitted", "overdue", "rejected"].includes(b.status));
  const isCustom = !!customDetails(account?.plan);
  const setup = currentBill ? setupFeeOn(account?.plan, currentBill) : null;
  const platformSettings = currentBill ? await prisma.platformSettings.findFirst() : null;

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-th-ink">Billing & Plan</h1>
        <p className="text-th-muted text-sm mt-1">Manage your subscription</p>
      </div>

      {trialDaysLeft !== null && (
        <div className={`rounded-xl border p-4 text-sm ${trialDaysLeft <= 0 ? "border-th-danger/30 bg-th-danger-soft text-th-danger" : "border-th-due/30 bg-th-due-soft text-th-due"}`}>
          {trialDaysLeft <= 0
            ? `Your free trial has ended. Subscribe to ${account?.plan.name ?? "a plan"} (${peso(account?.plan.price ?? BASIC.price)}/month) below to keep using TenantHub.`
            : `Your free trial ends in ${trialDaysLeft} day${trialDaysLeft === 1 ? "" : "s"} (${formatDate(account!.trialEndsAt!)}). Subscribe anytime for ${peso(account?.plan.price ?? BASIC.price)}/month — no interruption, nothing to set up again.`}
        </div>
      )}

      {/* Current Plan */}
      <div className="rounded-xl border border-th-accent/30 bg-th-brand-soft p-6">
        <div className="flex items-center justify-between mb-3">
          <div>
            <p className="text-xs text-th-accent font-medium uppercase tracking-wide">Current Plan</p>
            <h2 className="text-2xl font-bold text-th-ink mt-1">{account?.plan.name}{inTrial ? " — Free trial" : ""}</h2>
          </div>
          <Badge variant="default" className="text-sm px-3 py-1">
            {account?.plan.price === 0 ? "Free" : `${peso(account?.plan.price ?? 0)}/mo`}
          </Badge>
        </div>

        {/* Usage */}
        <div className="grid grid-cols-3 gap-3 mt-4">
          {[
            { label: "Properties", used: propCount, max: account?.plan.maxProperties },
            { label: "Units", used: unitCount, max: account?.plan.maxUnits },
            { label: "Tenants", used: tenantCount, max: account?.plan.maxTenants },
          ].map(({ label, used, max }) => (
            <div key={label} className="rounded-lg bg-th-surface p-3">
              <p className="text-xs text-th-faint">{label}</p>
              <p className="text-lg font-bold text-th-ink">
                {used}
                <span className="text-sm font-normal text-th-muted">/{max === -1 ? "∞" : max}</span>
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Pay Now */}
      {currentBill && (
        <div className={`rounded-xl border p-6 ${currentBill.status === "overdue" || currentBill.status === "rejected" ? "border-th-danger/30 bg-th-danger-soft" : "border-th-due/30 bg-th-due-soft"}`}>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-semibold text-th-ink">
                {inTrial && currentBill.status === "pending"
                  ? "Subscribe to keep TenantHub after your trial"
                  : currentBill.status === "overdue"
                  ? "Account Paused — Payment Overdue"
                  : currentBill.status === "rejected"
                  ? "Payment Rejected — Please Resubmit"
                  : "Subscription Payment Due"}
              </h2>
              <p className="text-sm text-th-muted mt-1">
                {currentBill.period} · {formatCurrency(currentBill.amount)} · Due {formatDate(currentBill.dueDate)}
              </p>
              {setup && <p className="text-sm text-th-muted">{formatCurrency(setup.monthly)} subscription + {formatCurrency(setup.setupFee)} one-time setup fee</p>}
              {currentBill.status === "submitted" && (
                <p className="text-sm text-th-accent mt-1">Submitted — awaiting approval.</p>
              )}
              {currentBill.status === "rejected" && (
                <p className="text-sm text-th-danger mt-1">
                  We couldn&apos;t verify your last submission (ref: {currentBill.referenceNumber ?? "—"}). Please double-check and resubmit below.
                </p>
              )}
            </div>
            <Badge variant={currentBill.status === "overdue" || currentBill.status === "rejected" ? "destructive" : "warning"}>{currentBill.status}</Badge>
          </div>

          {currentBill.status !== "submitted" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                {platformSettings?.gcashNumber && (
                  <div>
                    <p className="text-xs text-th-faint">GCash</p>
                    <p className="text-th-ink font-medium">{platformSettings.gcashNumber}</p>
                    {platformSettings.gcashQrUrl && (
                      <img src={platformSettings.gcashQrUrl} alt="GCash QR" className="mt-2 h-40 w-40 rounded-lg border border-th-line object-contain bg-white" />
                    )}
                  </div>
                )}
                {platformSettings?.mayaNumber && (
                  <div>
                    <p className="text-xs text-th-faint">Maya</p>
                    <p className="text-th-ink font-medium">{platformSettings.mayaNumber}</p>
                    {platformSettings.mayaQrUrl && (
                      <img src={platformSettings.mayaQrUrl} alt="Maya QR" className="mt-2 h-40 w-40 rounded-lg border border-th-line object-contain bg-white" />
                    )}
                  </div>
                )}
                {!platformSettings?.gcashNumber && !platformSettings?.mayaNumber && (
                  <p className="text-sm text-th-faint">Payment details haven&apos;t been set up yet — contact support.</p>
                )}
              </div>
              <BillingPayForm />
            </div>
          )}
        </div>
      )}

      {/* Plans */}
      {!isCustom && currentBill?.status !== "submitted" && plans.some((p) => p.name === BASIC.name || p.name === PRO.name) && (
        <div>
          <h2 className="text-lg font-semibold text-th-ink mb-1">Plans</h2>
          <p className="text-sm text-th-muted mb-3">
            Both plans include every feature; they differ only in how many tenants you have. You have {tenantCount} active tenant{tenantCount === 1 ? "" : "s"}.
            {!plans.some((p) => p.id === account?.planId) && account?.plan.price ? ` You're on the earlier ${peso(account.plan.price)} plan, which you keep as long as you stay subscribed.` : ""}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {plans.filter((p) => p.name === BASIC.name || p.name === PRO.name).map((plan) => {
              const isCurrent = plan.id === account?.planId;
              const tooSmall = plan.maxTenants >= 0 && tenantCount > plan.maxTenants;
              return (
                <div key={plan.id} className={`rounded-xl border p-5 ${isCurrent ? "border-th-accent/50 bg-th-brand-soft" : "border-th-line bg-th-surface"} transition-colors`}>
                  <div className="flex items-center justify-between mb-1">
                    <h3 className="font-semibold text-th-ink">{plan.name}</h3>
                    {isCurrent && <Badge variant="default">Current</Badge>}
                  </div>
                  <p className="text-2xl font-bold text-th-ink mb-3">
                    {peso(plan.price)}<span className="text-sm font-normal text-th-muted">/mo</span>
                  </p>
                  <ul className="space-y-1 mb-4">
                    {(PLAN_FEATURES[plan.name] ?? []).map((f) => (
                      <li key={f} className="flex items-center gap-1.5 text-xs text-th-muted">
                        <CheckCircle className="h-3 w-3 text-th-paid shrink-0" />
                        {f}
                      </li>
                    ))}
                  </ul>
                  {!isCurrent && !tooSmall && <UpgradeButton planId={plan.id} label={plan.price > (account?.plan.price ?? 0) ? `Upgrade to ${plan.name}` : `Switch to ${plan.name}`} />}
                  {!isCurrent && tooSmall && <p className="text-xs text-th-faint">For up to {plan.maxTenants} tenants. You have {tenantCount}.</p>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Billing History */}
      {account?.billingRecords && account.billingRecords.length > 0 && (
        <div>
          <h2 className="text-lg font-semibold text-th-ink mb-3">Billing History</h2>
          <div className="rounded-xl border border-th-line overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-th-line bg-th-surface">
                  <th className="text-left px-4 py-3 text-th-muted font-medium">Period</th>
                  <th className="text-left px-4 py-3 text-th-muted font-medium">Amount</th>
                  <th className="text-left px-4 py-3 text-th-muted font-medium">Status</th>
                  <th className="text-left px-4 py-3 text-th-muted font-medium">Paid At</th>
                  <th className="text-left px-4 py-3 text-th-muted font-medium">Documents</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-th-line">
                {account.billingRecords.map((b) => (
                  <tr key={b.id} className="hover:bg-th-raised">
                    <td className="px-4 py-3 text-th-ink">{b.period}</td>
                    <td className="px-4 py-3 text-th-ink">{formatCurrency(b.amount)}</td>
                    <td className="px-4 py-3">
                      <Badge variant={b.status === "paid" ? "success" : b.status === "overdue" || b.status === "rejected" ? "destructive" : "warning"}>
                        {b.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-th-muted">{b.paidAt ? formatDate(b.paidAt) : "—"}</td>
                    <td className="px-4 py-3">
                      <div className="flex gap-3 text-xs">
                        <a href={`/api/billing/${b.id}/pdf?type=invoice`} className="text-th-accent hover:text-th-accent">Invoice</a>
                        {b.status === "paid" && <a href={`/api/billing/${b.id}/pdf?type=receipt`} className="text-th-paid hover:text-th-paid">Receipt</a>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
