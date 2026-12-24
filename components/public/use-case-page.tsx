import Link from "next/link";
import type { ReactNode } from "react";
import { PageShell } from "./page-shell";
import { FaqList } from "./faq-list";
import { faqJsonLd, jsonLdString, type FaqItem } from "@/lib/seo";

export interface UseCase {
  eyebrow: string;
  title: ReactNode;
  intro: string;
  jobs: { title: string; body: string }[];
  table: { heading: string; intro: string; rows: [string, string][] };
  links: { href: string; label: string }[];
  faq: FaqItem[];
}

/** A page for one kind of rental: the jobs it involves, how to set it up, and common questions. */
export function UseCasePage({ data }: { data: UseCase }) {
  return (
    <PageShell eyebrow={data.eyebrow} title={data.title} intro={data.intro}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(faqJsonLd(data.faq)) }} />
      <section className="px-4 pb-20 sm:px-6">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-x-16 gap-y-10 border-t border-th-line pt-12 md:grid-cols-2">
          {data.jobs.map((j) => (
            <div key={j.title}>
              <h2 className="th-display text-[27px] leading-[1.15] text-th-ink">{j.title}</h2>
              <p className="mt-3 text-[16px] leading-relaxed text-th-muted">{j.body}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="border-y border-th-line bg-th-tint px-4 py-16 sm:px-6">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 md:grid-cols-[1fr_1.5fr]">
          <div>
            <h2 className="th-display text-[34px] leading-[1.1] text-th-ink">{data.table.heading}</h2>
            <p className="mt-3 text-[16px] leading-relaxed text-th-muted">{data.table.intro}</p>
          </div>
          <dl className="divide-y divide-th-line border-y border-th-line">
            {data.table.rows.map(([k, v]) => (
              <div key={k} className="grid grid-cols-1 gap-1 py-4 sm:grid-cols-[190px_1fr] sm:gap-6">
                <dt className="text-[15px] font-semibold text-th-ink">{k}</dt>
                <dd className="text-[15px] leading-relaxed text-th-muted">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      <section className="px-4 py-16 sm:px-6 sm:py-20">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 md:grid-cols-[1fr_1.5fr]">
          <div>
            <h2 className="th-display text-[34px] leading-[1.1] text-th-ink">Common questions</h2>
            <p className="mt-6 text-[14px] text-th-muted">You may also need</p>
            <ul className="mt-2 space-y-2">
              {data.links.map((l) => <li key={l.href}><Link href={l.href} className="text-[15px] text-th-accent underline underline-offset-4">{l.label}</Link></li>)}
            </ul>
          </div>
          <FaqList items={data.faq} />
        </div>
      </section>
    </PageShell>
  );
}
