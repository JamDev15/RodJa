import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/utils";
import { PlanActions } from "./plan-actions";
import { CustomPriceGuide } from "./custom-price-guide";
import { isStandardPlan } from "@/lib/pricing";
import { ensureStandardPlans } from "@/lib/plans";
import Link from "next/link";
import { customDetails } from "@/lib/custom-plan-details";

const FEATURE_LABELS: Record<string, string> = {
  smsReminders: "SMS Reminders",
  paymentProof: "Payment Proof Upload",
  publicListings: "Public Listings",
  maintenance: "Maintenance Module",
  exportPdf: "PDF/CSV Export",
  apiAccess: "API Access",
  whiteLabelBranding: "White-label Branding",
};

function formatLimit(n: number): string {
  return n === -1 ? "Unlimited" : String(n);
}

export default async function AdminPlansPage() {
  await ensureStandardPlans();
  const allPlans = await prisma.plan.findMany({
    orderBy: { price: "asc" },
    include: { _count: { select: { accounts: true } }, accounts: { select: { id: true, name: true }, take: 1 } },
  });
  // Custom plans belong to one landlord each and are never on sale, so they get their own list.
  // Earlier plans show only while someone is still on them.
  const plans = allPlans.filter((p) => !customDetails(p) && (isStandardPlan(p.id) || p._count.accounts > 0));
  const customPlans = allPlans.filter((p) => customDetails(p) && p.accounts.length > 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-th-ink">Plans</h1>
        <p className="text-th-muted text-sm mt-1">Subscription tiers and how many accounts are on each</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {plans.map((plan) => {
          const features = (plan.features && typeof plan.features === "object" ? plan.features : {}) as Record<string, boolean>;
          return (
            <div key={plan.id} className="rounded-xl border border-th-line bg-th-surface p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-th-ink">{plan.name}</h2>
                  <p className="text-sm text-th-muted">
                    {plan.price === 0 ? "Free" : `${formatCurrency(plan.price)}/mo`}
                  </p>
                </div>
                <Badge variant={isStandardPlan(plan.id) && plan.isActive ? "success" : "secondary"}>
                  {!isStandardPlan(plan.id) ? "Earlier plan" : plan.isActive ? "On sale" : "Not on sale"}
                </Badge>
              </div>

              <div className="grid grid-cols-3 gap-2 text-sm">
                <div className="rounded-lg bg-th-surface p-2 text-center">
                  <p className="text-th-ink font-semibold">{formatLimit(plan.maxProperties)}</p>
                  <p className="text-xs text-th-faint">Properties</p>
                </div>
                <div className="rounded-lg bg-th-surface p-2 text-center">
                  <p className="text-th-ink font-semibold">{formatLimit(plan.maxUnits)}</p>
                  <p className="text-xs text-th-faint">Units</p>
                </div>
                <div className="rounded-lg bg-th-surface p-2 text-center">
                  <p className="text-th-ink font-semibold">{formatLimit(plan.maxTenants)}</p>
                  <p className="text-xs text-th-faint">Tenants</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {Object.entries(features)
                  .filter(([, enabled]) => enabled)
                  .map(([key]) => (
                    <span key={key} className="rounded-full bg-th-brand-soft px-2 py-0.5 text-xs text-th-accent">
                      {FEATURE_LABELS[key] ?? key}
                    </span>
                  ))}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-th-line">
                <p className="text-sm text-th-muted">
                  <span className="text-th-ink font-semibold">{plan._count.accounts}</span> account{plan._count.accounts === 1 ? "" : "s"} on this plan
                </p>
                {isStandardPlan(plan.id) && <PlanActions planId={plan.id} isActive={plan.isActive} />}
              </div>
            </div>
          );
        })}
        {plans.length === 0 && (
          <p className="text-th-faint text-sm">No plans yet — they're created automatically on first signup.</p>
        )}
      </div>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold text-th-ink">Custom plans</h2>
          <p className="mt-1 text-sm text-th-muted">Landlords with their own price. Set one with the Custom plan button in <Link href="/admin/accounts" className="text-th-accent hover:underline">Accounts</Link>.</p>
        </div>
        {customPlans.length > 0 && (
          <ul className="divide-y divide-th-line rounded-xl border border-th-line bg-th-surface">
            {customPlans.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm">
                <Link href={`/admin/accounts/${p.accounts[0].id}`} className="font-medium text-th-ink hover:text-th-violet">{p.accounts[0].name}</Link>
                <span className="text-th-muted"><span className="font-semibold text-th-ink">{formatCurrency(p.price)}/mo</span> · {p.maxTenants < 0 ? "no tenant limit" : `up to ${p.maxTenants} tenants`}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <CustomPriceGuide />
    </div>
  );
}
