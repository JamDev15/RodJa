import type { Metadata } from "next";
import Link from "next/link";
import { PageShell } from "@/components/public/page-shell";
import { SUPPORT_EMAIL } from "@/components/public/legal-page";

export const metadata: Metadata = {
  title: "About TenantHub",
  description: "TenantHub is rental management software made in the Philippines for landlords with apartments, boarding houses, dorms and bedspaces.",
  alternates: { canonical: "/about" },
  openGraph: { url: "/about" },
};

const FACEBOOK = "https://www.facebook.com/profile.php?id=61592543656137";
const PROMISES = [
  { title: "Your rent goes to you", body: "Tenants pay to your own GCash, Maya or bank account. TenantHub records the payment. It never holds your money." },
  { title: "Your records stay yours", body: "Download everything as Excel or CSV when you want. If your plan ends, your account pauses and nothing is deleted." },
  { title: "Built around local rentals", body: "Kuryente and tubig by submeter, advance and deposit, a due date for each tenant, and rent that arrives by GCash with a screenshot." },
];

export default function AboutPage() {
  return (
    <PageShell eyebrow="About" title={<>Made in the Philippines, <em>for the people who rent it out.</em></>} intro="TenantHub helps landlords keep track of rent, bills and leases without the notebook, the Excel file and the late-night follow-up texts.">
      <section className="px-4 pb-20 sm:px-6">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-12 border-t border-th-line pt-12 md:grid-cols-[1fr_1.4fr]">
          <h2 className="th-display text-[34px] leading-[1.1] text-th-ink sm:text-[42px]">Why it exists</h2>
          <div className="space-y-5 text-[17px] leading-relaxed text-th-muted">
            <p>Most property software is made for big buildings in other countries. It expects card payments, long forms and an office to run it.</p>
            <p>Many landlords here have a few rooms, a caretaker and a phone. Rent comes in through GCash, bills are split by submeter, and the hardest part is asking someone you know to pay on time.</p>
            <p>TenantHub is made for that. It keeps the record, sends the reminder and issues the receipt, so you can have an easier conversation with your tenants.</p>
            <p className="text-th-ink">Jamilah Duarte, Founder</p>
          </div>
        </div>
      </section>
      <section className="border-y border-th-line bg-th-tint px-4 py-16 sm:px-6">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 md:grid-cols-3">
          {PROMISES.map((p) => (
            <div key={p.title}>
              <h2 className="text-[18px] font-semibold text-th-ink">{p.title}</h2>
              <p className="mt-2 text-[15px] leading-relaxed text-th-muted">{p.body}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <h2 className="th-display text-[34px] text-th-ink">Talk to us</h2>
          <p className="mt-3 max-w-xl text-[16px] leading-relaxed text-th-muted">
            Email{" "}<a className="font-medium text-th-accent underline underline-offset-4" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>, message our{" "}<a className="font-medium text-th-accent underline underline-offset-4" href={FACEBOOK} rel="noopener">Facebook Page</a>, or tick “call me” when you{" "}<Link className="font-medium text-th-accent underline underline-offset-4" href="/signup">sign up</Link>{" "}and we&apos;ll help you set up your first property.
          </p>
        </div>
      </section>
    </PageShell>
  );
}
