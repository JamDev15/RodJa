import type { Metadata } from "next";
import { PageShell } from "@/components/public/page-shell";
import { FaqList } from "@/components/public/faq-list";
import { PricingPlans } from "@/components/public/pricing-plans";
import { Notice } from "@/components/public/ui";
import { HIDE_IN_APP, ONLY_IN_APP } from "@/lib/android-app";
import { CUSTOM_FROM, STARTER, TRIAL_DAYS, peso } from "@/lib/pricing";
import { FAQ, faqJsonLd, jsonLdString, softwareJsonLd, type FaqItem } from "@/lib/seo";

export const metadata: Metadata = {
  title: `Pricing: from ${peso(STARTER.price)} a month`,
  description: `TenantHub starts at ${peso(STARTER.price)}/month for up to 20 tenants. Every plan has every feature. Try it free for ${TRIAL_DAYS} days, no card needed.`,
  alternates: { canonical: "/pricing" },
  openGraph: { url: "/pricing" },
};

const QUESTIONS: FaqItem[] = [
  { q: "What counts as a tenant?", a: "Each active tenant on your account. Tenants who have moved out or been deleted don't count, and neither do vacant rooms." },
  { q: "What if I get more tenants than my plan allows?", a: "TenantHub tells you when you reach the limit. Switch to the next plan in Settings, under Billing & plan, to add more." },
  { q: "Can I move to a smaller plan?", a: "Yes, if your tenants fit. The change is immediate and your next bill uses the lower price." },
  { q: "How do I pay for TenantHub?", a: "By GCash or Maya. Send the payment, enter the reference number in Billing & plan, and we confirm it." },
  { q: "When do I need a Custom plan?", a: `When you have a large property, or billing rules the standard setup doesn't cover. It starts at ${peso(CUSTOM_FROM)} a month plus a one-time setup fee. Email support@tenant-hub.app and tell us what you need.` },
  ...FAQ.filter((f) => f.q.startsWith("What happens when")),
];

export default function PricingPage() {
  return (
    <PageShell eyebrow="Pricing" title={<>Pay for your size. <em>Get every feature.</em></>} intro="Pick by how many tenants you have. Properties and units are unlimited on every plan.">
      {[softwareJsonLd(), faqJsonLd(QUESTIONS)].map((d, i) => <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(d) }} />)}
      <div className={`px-4 pb-20 sm:px-6 ${ONLY_IN_APP}`}><div className="mx-auto max-w-6xl"><Notice tone="info">Plans aren&apos;t sold inside the app. For help, email support@tenant-hub.app.</Notice></div></div>
      <div className={HIDE_IN_APP}>
        <section className="px-4 pb-20 sm:px-6"><div className="mx-auto max-w-6xl"><PricingPlans /></div></section>
        <section className="border-t border-th-line px-4 py-16 sm:px-6 sm:py-20">
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 md:grid-cols-[1fr_1.5fr]">
            <h2 className="th-display text-[34px] leading-[1.1] text-th-ink sm:text-[44px]">Pricing questions</h2>
            <FaqList items={QUESTIONS} />
          </div>
        </section>
      </div>
    </PageShell>
  );
}
