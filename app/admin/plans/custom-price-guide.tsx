import { CUSTOM_FROM, peso } from "@/lib/pricing";

const GUIDE = [
  { part: "Monthly", price: `From ${peso(CUSTOM_FROM)}`, covers: "Everything in Business, upkeep of the custom setup and priority support" },
  { part: "Small setup", price: "₱5,000 to ₱10,000, once", covers: "Importing tenants, their own bill format, simple billing rules" },
  { part: "New feature", price: "From ₱15,000, once", covers: "Custom reports, special workflows, connections to other systems" },
];

/** What to quote for a custom plan. The website shows only the monthly starting price. */
export function CustomPriceGuide() {
  return (
    <section className="rounded-xl border border-th-line bg-th-surface p-5">
      <h2 className="font-semibold text-th-ink">Custom price guide</h2>
      <p className="mt-1 text-sm text-th-muted">What to quote. The website shows only the monthly starting price.</p>
      <dl className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
        {GUIDE.map((c) => (
          <div key={c.part}>
            <dt className="text-xs text-th-faint">{c.part}</dt>
            <dd className="mt-0.5 font-semibold text-th-ink">{c.price}</dd>
            <dd className="mt-1 text-sm text-th-muted">{c.covers}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
