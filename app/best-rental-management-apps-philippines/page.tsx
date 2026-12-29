import type { Metadata } from "next";
import Link from "next/link";
import { FaqList } from "@/components/public/faq-list";
import { PageShell } from "@/components/public/page-shell";
import { Notice } from "@/components/public/ui";
import { HIDE_IN_APP, ONLY_IN_APP } from "@/lib/android-app";
import { APPS, CHECKED_ON, COMPARE_FAQ, COMPARE_ROWS, type ComparedApp } from "@/lib/compare";
import { SITE_URL, faqJsonLd, jsonLdString } from "@/lib/seo";

const PATH = "/best-rental-management-apps-philippines";
const TITLE = "Best rental management apps in the Philippines";
const DESCRIPTION = "Eight rental management apps for Philippine landlords compared: prices in pesos, free plans, SMS reminders, GCash proof and contracts, with a link to each app.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { type: "article", url: PATH, title: TITLE, description: DESCRIPTION },
};

const checked = new Intl.DateTimeFormat("en-PH", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${CHECKED_ON}T00:00:00Z`));

const articleLd = {
  "@context": "https://schema.org",
  "@type": "Article",
  headline: TITLE,
  description: DESCRIPTION,
  dateModified: CHECKED_ON,
  mainEntityOfPage: `${SITE_URL}${PATH}`,
  author: { "@id": `${SITE_URL}/#organization` },
  publisher: { "@id": `${SITE_URL}/#organization` },
};

const link = "text-th-accent underline underline-offset-4";

function AppLink({ app, children }: { app: ComparedApp; children: React.ReactNode }) {
  return app.ours
    ? <Link href={app.url} className={link}>{children}</Link>
    : <a href={app.url} target="_blank" rel="noopener" className={link}>{children}</a>;
}

export default function BestAppsPage() {
  return (
    <PageShell
      eyebrow="App comparison"
      title={<>Best rental management apps <em>in the Philippines.</em></>}
      intro="Eight apps for boarding houses, apartments and condos, with what each one costs and who it suits."
    >
      {[articleLd, faqJsonLd(COMPARE_FAQ)].map((d, i) => <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(d) }} />)}
      <div className={`px-4 pb-20 sm:px-6 ${ONLY_IN_APP}`}><div className="mx-auto max-w-6xl"><Notice tone="info">This comparison is on our website. For help, email support@tenant-hub.app.</Notice></div></div>
      <div className={HIDE_IN_APP}>
        <section className="px-4 pb-14 sm:px-6">
          <div className="mx-auto max-w-6xl">
            <Notice tone="info">We make TenantHub, so we list it first and mark it as ours. The details of every other app come from its own website, checked on {checked}. Prices change, so confirm before you subscribe.</Notice>
          </div>
        </section>

        <section className="border-t border-th-line px-4 py-14 sm:px-6">
          <div className="mx-auto max-w-6xl">
            <h2 className="th-display text-[34px] leading-[1.1] text-th-ink">Quick picks</h2>
            <dl className="mt-8 grid grid-cols-1 gap-x-16 md:grid-cols-2">
              {APPS.map((a) => (
                <div key={a.name} className="border-t border-th-line py-4">
                  <dt className="text-[16px] font-semibold text-th-ink"><a href={`#${a.name.toLowerCase()}`} className="hover:underline">{a.name}</a>{a.ours && <span className="ml-2 text-[13px] font-normal text-th-muted">our app</span>}</dt>
                  <dd className="mt-1 text-[15px] leading-relaxed text-th-muted">{a.bestFor}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="border-y border-th-line bg-th-tint px-4 py-14 sm:px-6">
          <div className="mx-auto max-w-6xl">
            <h2 className="th-display text-[34px] leading-[1.1] text-th-ink">Prices and features</h2>
            <p className="mt-3 max-w-xl text-[16px] leading-relaxed text-th-muted">&ldquo;Not listed&rdquo; means we didn&apos;t find it on the app&apos;s website. Ask them before ruling it out.</p>
            <div className="mt-8 space-y-10">
              {APPS.map((a) => (
                <article key={a.name} id={a.name.toLowerCase()} className="scroll-mt-24 border-t border-th-line pt-6 md:grid md:grid-cols-[220px_1fr] md:gap-10">
                  <div>
                    <h3 className="th-display text-[27px] leading-[1.15] text-th-ink">{a.name}</h3>
                    <p className="mt-2 text-[14px]"><AppLink app={a}>{a.ours ? "See TenantHub" : `Visit ${a.name}`}</AppLink></p>
                  </div>
                  <div className="mt-5 md:mt-0">
                    <dl className="grid grid-cols-1 gap-x-10 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                      {COMPARE_ROWS.map((r) => (
                        <div key={r.key}>
                          <dt className="text-[13px] font-semibold text-th-ink">{r.label}</dt>
                          <dd className="mt-0.5 text-[15px] leading-relaxed text-th-muted">{a[r.key]}</dd>
                        </div>
                      ))}
                    </dl>
                    <p className="mt-5 text-[15px] leading-relaxed text-th-ink">{a.goodToKnow}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="px-4 py-14 sm:px-6">
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 md:grid-cols-[1fr_1.5fr]">
            <h2 className="th-display text-[34px] leading-[1.1] text-th-ink">How to choose</h2>
            <ol className="space-y-5 text-[16px] leading-relaxed text-th-muted">
              <li><strong className="font-semibold text-th-ink">Count your tenants and your units.</strong> Some apps charge by tenant and others by unit, so the cheapest one changes with your setup.</li>
              <li><strong className="font-semibold text-th-ink">Decide how you&apos;ll remind people.</strong> If your tenants rarely check email, put SMS reminders at the top of your list.</li>
              <li><strong className="font-semibold text-th-ink">Check how utilities are billed.</strong> If each room has a submeter, make sure the app computes the bill from the readings. You can test the math with our <Link href="/tools/submeter-electric-bill-calculator" className={link}>free submeter calculator</Link>.</li>
              <li><strong className="font-semibold text-th-ink">Ask who holds the money.</strong> With most of these apps, tenants pay straight to you. With online payment, ask about fees and when you receive it.</li>
              <li><strong className="font-semibold text-th-ink">Make sure you can leave.</strong> Look for a way to download your records before you put a year of payments in.</li>
            </ol>
          </div>
        </section>

        <section className="border-t border-th-line px-4 py-16 sm:px-6">
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 md:grid-cols-[1fr_1.5fr]">
            <div>
              <h2 className="th-display text-[34px] leading-[1.1] text-th-ink">Common questions</h2>
              <p className="mt-4 text-[15px] leading-relaxed text-th-muted">Did we get something wrong about your app? Email <a href="mailto:support@tenant-hub.app" className={link}>support@tenant-hub.app</a> and we&apos;ll correct it.</p>
            </div>
            <FaqList items={COMPARE_FAQ} />
          </div>
        </section>
      </div>
    </PageShell>
  );
}
