import type { Metadata } from "next";
import { Check } from "lucide-react";
import { PageShell } from "@/components/public/page-shell";
import { ContractVignette, HistoryVignette, WorkflowVignette } from "@/components/public/vignettes";

export const metadata: Metadata = {
  title: "Features: rent tracking, reminders, e-signed leases",
  description: "See what TenantHub does for Philippine landlords: rent and utility ledgers, SMS and email reminders, payment proof by QR, receipts, e-signed leases and a tenant portal.",
  alternates: { canonical: "/features" },
  openGraph: { url: "/features" },
};

const MAIN = [
  {
    id: "reminders", title: "Reminders that stop when they pay", visual: <WorkflowVignette />,
    body: "Pick the days before and after the due date. TenantHub sends the SMS, email or app notice, and leaves tenants alone once the bill is paid.",
    points: ["SMS, email, push and portal notices", "Your own messages and schedule", "Multi-step follow-ups, with an alert to you if it's still unpaid"],
  },
  {
    id: "e-signatures", title: "Leases signed on a phone", visual: <ContractVignette />,
    body: "Start from the Philippine lease template or upload your own PDF or Word file. You sign, your tenant signs from a private link, and you both get the finished PDF.",
    points: ["No account needed for the tenant", "Signatures on the last page or every page", "An audit trail saved with each contract"],
  },
  {
    id: "history", title: "Proof of every message", visual: <HistoryVignette />,
    body: "When someone says they never got the bill, you can check. Every reminder, invoice, receipt and contract is logged with the date and whether it was delivered.",
    points: ["Full text of each message", "Delivery status", "Search by tenant"],
  },
];

const MORE = [
  { group: "Collecting rent", items: ["Monthly ledger per tenant: paid, partial or overdue", "Rent, kuryente, tubig and other charges on one bill", "Tenants pay to your own GCash, Maya or bank by QR", "Payment proof upload, approved with one tap", "Invoices and receipts sent as PDF"] },
  { group: "Running the property", items: ["Properties, rooms and vacancies in one place", "Submeter readings, with a login for caretakers", "Repair requests with photos", "Deposits, move-in checklists and move-outs", "Expenses, petty cash and downloadable reports"] },
  { group: "For your tenants", items: ["Portal login with phone number and PIN", "Balance, bills and receipts any time", "Group chats and announcements", "Works in any phone browser, nothing to install"] },
];

export default function FeaturesPage() {
  return (
    <PageShell eyebrow="Features" title={<>Everything between <em>move-in and move-out.</em></>} intro="Rent, bills, reminders, leases and repairs for apartments, boarding houses, dorms and bedspaces. Every plan includes every feature.">
      <div className="px-4 sm:px-6">
        <div className="mx-auto max-w-6xl divide-y divide-th-line border-y border-th-line">
          {MAIN.map((f, i) => (
            <section key={f.id} id={f.id} className="grid scroll-mt-20 grid-cols-1 items-center gap-10 py-16 md:grid-cols-2 md:gap-16">
              <div className={i % 2 ? "md:order-2" : ""}>
                <h2 className="th-display text-[32px] leading-[1.1] text-th-ink sm:text-[40px]">{f.title}</h2>
                <p className="mt-4 text-[16px] leading-relaxed text-th-muted">{f.body}</p>
                <ul className="mt-5 space-y-2.5">
                  {f.points.map((p) => <li key={p} className="flex items-start gap-2.5 text-[15px] text-th-ink"><Check className="mt-1 h-4 w-4 shrink-0 text-th-paid" strokeWidth={2.5} />{p}</li>)}
                </ul>
              </div>
              <div aria-hidden>{f.visual}</div>
            </section>
          ))}
        </div>
      </div>
      <section className="px-4 py-20 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <h2 className="th-display text-[34px] leading-[1.1] text-th-ink sm:text-[44px]">And the rest of the work</h2>
          <div className="mt-10 grid grid-cols-1 gap-10 md:grid-cols-3">
            {MORE.map((m) => (
              <div key={m.group}>
                <h3 className="text-[17px] font-semibold text-th-ink">{m.group}</h3>
                <ul className="mt-4 space-y-3 border-t border-th-line pt-4">
                  {m.items.map((x) => <li key={x} className="text-[15px] leading-relaxed text-th-muted">{x}</li>)}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>
    </PageShell>
  );
}
