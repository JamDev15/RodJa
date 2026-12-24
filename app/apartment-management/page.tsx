import type { Metadata } from "next";
import { UseCasePage } from "@/components/public/use-case-page";

export const metadata: Metadata = {
  title: "Apartment management software for landlords",
  description: "Apartment management software for Philippine landlords: leases with e-signatures, rent and utility billing, deposits, repairs, expenses and monthly reports.",
  alternates: { canonical: "/apartment-management" },
  openGraph: { url: "/apartment-management" },
};

export default function Page() {
  return (
    <UseCasePage
      data={{
        eyebrow: "For apartments, condo units and houses",
        title: <>Apartment management <em>from lease to move-out.</em></>,
        intro: "Longer leases mean more paperwork: contracts, deposits, repairs and renewals. TenantHub keeps it all under the unit it belongs to, whether you own three doors or several buildings.",
        jobs: [
          { title: "Sign leases without meeting up", body: "Fill in the Philippine lease template or upload your own contract. Your tenant reads and signs it on a phone, and you both receive the signed PDF." },
          { title: "Track every deposit", body: "Record what each tenant paid at move-in, what it's for and what was deducted. When they leave, the numbers are already there." },
          { title: "Bill rent and utilities together", body: "Send one itemized invoice for rent, kuryente, tubig and other charges. Record partial payments and see what is still owed." },
          { title: "Follow repairs to the end", body: "Tenants report a problem with photos. You assign it, add updates and keep the history of what was fixed in each unit." },
          { title: "See what your rentals earn", body: "Log repairs, utilities and petty cash as expenses. Reports compare what came in with what went out, and download for your accountant." },
          { title: "Keep proof of everything", body: "Contracts, invoices, receipts and messages stay with the tenant's record. You can look up what was sent and when." },
        ],
        table: {
          heading: "Through a tenant's stay",
          intro: "What TenantHub handles at each step.",
          rows: [
            ["Vacant unit", "A shareable listing with the rent and your contact number"],
            ["Move-in", "Signed lease, deposit and advance, checklist with photos"],
            ["Every month", "Invoice, reminders, payment proof and receipt"],
            ["During the stay", "Repair requests, announcements and messages"],
            ["Renewal", "The lease dates on record, with notice before one ends"],
            ["Move-out", "Final bill, deductions and the deposit to return"],
          ],
        },
        links: [
          { href: "/tools/move-in-cost-calculator", label: "Free move-in cost calculator" },
          { href: "/tools/prorated-rent-calculator", label: "Free prorated rent calculator" },
          { href: "/features#e-signatures", label: "How e-signed leases work" },
        ],
        faq: [
          { q: "Can I manage more than one building?", a: "Yes. Properties and units are unlimited on every plan. Each property keeps its own units, tenants and listing page." },
          { q: "Can I use my own lease contract?", a: "Yes. Upload it as a PDF or Word file and send it for signing, or start from the template." },
          { q: "Does TenantHub collect the rent for me?", a: "Tenants pay straight to your GCash, Maya or bank account. TenantHub records the payment, keeps the proof and sends the receipt." },
          { q: "Can I move my records from Excel?", a: "You can add properties and tenants yourself, starting with this month. If you have a large list, email support@tenant-hub.app and ask about setup help." },
          { q: "Can I export my data?", a: "Yes. Download your records as Excel or CSV whenever you need them." },
        ],
      }}
    />
  );
}
