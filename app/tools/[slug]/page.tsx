import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/public/page-shell";
import { MoveInCalculator, ProratedCalculator, ReceiptGenerator, SubmeterCalculator } from "@/components/tools/calculators";
import { TOOLS, type ToolSlug } from "@/lib/tools";

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => TOOLS.map((t) => ({ slug: t.slug }));

const FORMS: Record<ToolSlug, React.ComponentType> = {
  "rent-receipt-generator": ReceiptGenerator,
  "submeter-electric-bill-calculator": SubmeterCalculator,
  "prorated-rent-calculator": ProratedCalculator,
  "move-in-cost-calculator": MoveInCalculator,
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const t = TOOLS.find((x) => x.slug === slug);
  if (!t) return {};
  return { title: t.title, description: t.description, alternates: { canonical: `/tools/${slug}` }, openGraph: { url: `/tools/${slug}`, title: t.title, description: t.description } };
}

export default async function ToolPage({ params }: Props) {
  const { slug } = await params;
  const tool = TOOLS.find((t) => t.slug === slug);
  if (!tool) notFound();
  const Form = FORMS[tool.slug];
  return (
    <PageShell eyebrow="Free tool" title={tool.name} intro={tool.short}>
      <section className="px-4 pb-16 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <Form />
          <div className="mt-10 max-w-2xl space-y-2 text-[14px] leading-relaxed text-th-muted">{tool.notes.map((n) => <p key={n}>{n}</p>)}</div>
          <h2 className="mt-14 text-[15px] font-semibold text-th-ink">Other free tools</h2>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
            {TOOLS.filter((t) => t.slug !== slug).map((t) => <li key={t.slug}><Link href={`/tools/${t.slug}`} className="text-[15px] text-th-accent underline underline-offset-4">{t.name}</Link></li>)}
          </ul>
        </div>
      </section>
    </PageShell>
  );
}
