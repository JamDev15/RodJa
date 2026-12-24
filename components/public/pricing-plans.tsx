import Link from "next/link";
import { Check } from "lucide-react";
import { CUSTOM_FROM, PLANS, TRIAL_DAYS, peso } from "@/lib/pricing";

const PLAN = [
  "Unlimited properties and units",
  "Reminders by email, SMS, and push",
  "Invoices and automatic receipts",
  "E-signed lease contracts",
  "Workflows and message history",
  "Tenant portal, listings, and chat assistant",
];

const pill = "inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-[15px] font-semibold transition-colors";

/** Every plan, what they share, and Custom. Used on the homepage and /pricing. */
export function PricingPlans() {
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PLANS.map((plan) => (
          <div key={plan.id} className="th-shadow flex flex-col rounded-3xl border border-th-line bg-th-surface p-7">
            <p className="th-eyebrow">{plan.who}</p>
            <h3 className="th-display mt-2 text-[26px] text-th-ink">{plan.name}</h3>
            <p className="mt-5">
              <span className="th-display tabular text-[44px] leading-none text-th-ink">{peso(plan.price)}</span>
              <span className="mt-1 block text-[13px] text-th-muted">per month</span>
            </p>
            <Link href="/signup" className={`${pill} mt-7 w-full bg-th-brand text-th-on-brand hover:bg-th-brand-hover`} aria-label={`Start your free trial, ${plan.name} plan`}>
              Start free
            </Link>
          </div>
        ))}
      </div>

      <div className="mt-4 rounded-3xl border border-th-line bg-th-surface p-7 sm:p-8">
        <h3 className="text-[15px] font-semibold text-th-ink">Included in every plan</h3>
        <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {PLAN.map((l) => (
            <li key={l} className="flex items-start gap-2.5 text-[14px] text-th-ink">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-th-paid" strokeWidth={2.5} />{l}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-4 flex flex-col gap-5 rounded-3xl border border-th-line bg-th-tint p-7 sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div>
          <h3 className="th-display text-[26px] text-th-ink">Custom, from {peso(CUSTOM_FROM)} per month</h3>
          <p className="mt-1 max-w-xl text-[15px] leading-relaxed text-th-muted">For large properties or special billing needs. We set it up with you. A one-time setup fee applies.</p>
        </div>
        <a href="mailto:support@tenant-hub.app?subject=TenantHub%20custom%20plan" className={`${pill} shrink-0 border border-th-brand text-th-ink hover:bg-th-raised`}>Talk to us</a>
      </div>
      <p className="mt-6 text-center text-[14px] text-th-muted">
        First {TRIAL_DAYS} days free on every plan — no card or GCash needed to start.
      </p>
    </>
  );
}
