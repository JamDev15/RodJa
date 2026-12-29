import Link from "next/link";
import { BrandMark } from "./brand";
import { HIDE_IN_APP } from "@/lib/android-app";
import { STARTER, peso } from "@/lib/pricing";

const COLUMNS: { title: string; links: { href: string; label: string; hideInApp?: boolean }[] }[] = [
  {
    title: "Product",
    links: [
      { href: "/features", label: "Features" },
      { href: "/pricing", label: "Pricing", hideInApp: true },
      { href: "/boarding-house-management", label: "For boarding houses" },
      { href: "/apartment-management", label: "For apartments" },
      { href: "/best-rental-management-apps-philippines", label: "Compare rental apps", hideInApp: true },
      { href: "/tools", label: "Free tools" },
      { href: "/#faq", label: "Questions" },
      { href: "/signup", label: "Start a free trial" },
    ],
  },
  {
    title: "For tenants",
    links: [
      { href: "/tenant/login", label: "Tenant portal" },
      { href: "/listings", label: "Rentals available now" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "/about", label: "About" },
      { href: "/blog", label: "Blog" },
      { href: "mailto:support@tenant-hub.app", label: "Email us" },
    ],
  },
  {
    title: "Account",
    links: [
      { href: "/login", label: "Owner sign in" },
      { href: "/renew", label: "Reactivate an account", hideInApp: true },
      { href: "/privacy", label: "Privacy Policy" },
      { href: "/delete-account", label: "Delete your account" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-th-line bg-th-surface px-4 sm:px-6">
      <div className="mx-auto grid grid-cols-1 max-w-6xl gap-10 py-14 sm:grid-cols-2 md:grid-cols-[1.4fr_repeat(4,1fr)]">
        <div className="max-w-xs">
          <div className="flex items-center gap-2.5">
            <BrandMark className="h-7 w-7" />
            <span className="th-display text-[22px] text-th-ink">TenantHub</span>
          </div>
          <p className="mt-3 text-[14px] leading-relaxed text-th-muted">
            Rent tracking, reminders, leases, and receipts for landlords in the Philippines.
          </p>
        </div>
        {COLUMNS.map((c) => (
          <div key={c.title}>
            <h2 className="text-[13px] font-semibold text-th-ink">{c.title}</h2>
            <ul className="mt-3 space-y-2.5">
              {c.links.map((l) => (
                <li key={l.href} className={l.hideInApp ? HIDE_IN_APP : undefined}>
                  <Link href={l.href} className="text-[14px] text-th-muted transition-colors hover:text-th-ink">{l.label}</Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="mx-auto max-w-6xl border-t border-th-line">
        <div className="flex flex-col justify-between gap-2 py-6 text-[12px] text-th-faint sm:flex-row">
          <p>© {new Date().getFullYear()} TenantHub. Made in the Philippines.</p>
          <p className={HIDE_IN_APP}>Plans from {peso(STARTER.price)}/month, after a 3-day free trial. Prices in Philippine pesos.</p>
        </div>
      </div>
    </footer>
  );
}
