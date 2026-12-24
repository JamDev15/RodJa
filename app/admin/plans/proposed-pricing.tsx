import { Badge } from "@/components/ui/badge";
import { peso, planForTenants } from "@/lib/pricing";
import { PROPOSED_CUSTOM, PROPOSED_PLANS, PROPOSED_TRIAL_DAYS } from "@/lib/proposed-pricing";

const TH = "px-3 py-3 text-left font-medium text-th-muted";
const TD = "px-3 py-3 align-top";

/** Read-only: prices under review, next to what each size pays today. */
export function ProposedPricing() {
  return (
    <section className="space-y-4" aria-labelledby="proposed-pricing">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="proposed-pricing" className="text-lg font-semibold text-th-ink">Proposed pricing</h2>
          <Badge variant="secondary">Draft, not on sale</Badge>
        </div>
        <p className="mt-1 text-sm text-th-muted">
          For your review only. Sign-ups, bills and the website still use the plans above. The proposal also makes the free trial {PROPOSED_TRIAL_DAYS} days.
        </p>
      </div>

      <div className="overflow-x-auto rounded-xl border border-th-line bg-th-surface">
        <table className="w-full text-sm">
          <thead className="border-b border-th-line">
            <tr><th className={TH}>Tenants</th><th className={TH}>Now/mo</th><th className={TH}>Proposed/mo</th><th className={TH}>Texts/mo</th></tr>
          </thead>
          <tbody className="divide-y divide-th-line">
            {PROPOSED_PLANS.map((p) => (
              <tr key={p.tenants}>
                <td className={`${TD} text-th-ink`}>{p.tenants}</td>
                <td className={`${TD} text-th-muted`}>{peso(planForTenants(p.from).price)}</td>
                <td className={`${TD} font-semibold text-th-ink`}>{peso(p.price)}</td>
                <td className={`${TD} text-th-muted`}>{p.texts.toLocaleString("en-PH")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-xl border border-th-line bg-th-surface p-5">
        <h3 className="font-semibold text-th-ink">Custom</h3>
        <p className="mt-1 text-sm text-th-muted">For 200 or more tenants, several branches, or billing rules the standard setup doesn&apos;t cover.</p>
        <dl className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          {PROPOSED_CUSTOM.map((c) => (
            <div key={c.part}>
              <dt className="text-xs text-th-faint">{c.part}</dt>
              <dd className="mt-0.5 font-semibold text-th-ink">{c.price}</dd>
              <dd className="mt-1 text-sm text-th-muted">{c.covers}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
