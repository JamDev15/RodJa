"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { tabsFor } from "@/lib/nav";
import { cn } from "@/lib/utils";

/** Tabs for menu items that hold several pages (see lib/nav.ts). */
export function SectionTabs({ off, badges }: { off: string[]; badges: Record<string, number> }) {
  const pathname = usePathname();
  const propertyId = useSearchParams().get("propertyId");
  const section = tabsFor(pathname, new Set(off));
  if (!section) return null;
  // Keep the chosen property when moving between pages that are per property.
  const link = (href: string) => (propertyId && /^\/dashboard\/(operations|collections)/.test(href) ? `${href}?propertyId=${encodeURIComponent(propertyId)}` : href);
  return (
    <nav className="mb-5 flex gap-1 overflow-x-auto border-b border-th-line" aria-label={section.label}>
      {section.tabs.map((t) => {
        const on = t.id === section.active;
        const count = badges[t.id] ?? 0;
        return (
          <Link key={t.id} href={link(t.href)} aria-current={on ? "page" : undefined}
            className={cn("flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 text-sm", on ? "border-th-brand font-semibold text-th-brand" : "border-transparent text-th-muted hover:text-th-ink")}>
            {t.label}
            {count > 0 && <span className="rounded-full bg-th-danger px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white dark:text-th-on-brand">{count > 99 ? "99+" : count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
