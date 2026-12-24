import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, CalendarDays, Gauge, HandCoins, ReceiptText } from "lucide-react";
import { PageShell } from "@/components/public/page-shell";
import { TOOLS, type ToolSlug } from "@/lib/tools";

export const metadata: Metadata = {
  title: "Free tools for landlords",
  description: "Free calculators for Philippine landlords: rent receipts, submeter bills, prorated rent and move-in costs. No sign-up needed.",
  alternates: { canonical: "/tools" },
  openGraph: { url: "/tools" },
};
const ICONS: Record<ToolSlug, typeof Gauge> = { "rent-receipt-generator": ReceiptText, "submeter-electric-bill-calculator": Gauge, "prorated-rent-calculator": CalendarDays, "move-in-cost-calculator": HandCoins };

export default function ToolsPage() {
  return (
    <PageShell eyebrow="Tools" title={<>Free tools for <em>the monthly math.</em></>} intro="Use them as often as you like. No sign-up, and nothing you type leaves your browser.">
      <section className="px-4 pb-20 sm:px-6">
        <ul className="mx-auto grid max-w-6xl grid-cols-1 gap-4 md:grid-cols-2">
          {TOOLS.map((t) => {
            const Icon = ICONS[t.slug];
            return (
              <li key={t.slug}>
                <Link href={`/tools/${t.slug}`} className="group flex h-full items-start gap-5 rounded-3xl border border-th-line bg-th-surface p-7 transition-colors hover:border-th-accent/50">
                  <Icon className="mt-1 h-6 w-6 shrink-0 text-th-accent" />
                  <span className="flex-1">
                    <span className="th-display block text-[26px] leading-tight text-th-ink">{t.name}</span>
                    <span className="mt-2 block text-[15px] leading-relaxed text-th-muted">{t.short}</span>
                  </span>
                  <ArrowUpRight className="h-5 w-5 shrink-0 text-th-faint group-hover:text-th-accent" />
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </PageShell>
  );
}
