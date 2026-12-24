import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { BrandLink } from "./brand";
import { MobileMenu } from "./mobile-menu";
import { ThemeToggle } from "./theme-toggle";
import { HIDE_IN_APP } from "@/lib/android-app";

const LINKS: { href: string; label: string; hideInApp?: boolean }[] = [
  { href: "/features", label: "Features" },
  { href: "/pricing", label: "Pricing", hideInApp: true },
  { href: "/tools", label: "Tools" },
  { href: "/blog", label: "Blog" },
  { href: "/about", label: "About" },
  { href: "/listings", label: "Rentals" },
];

export function SiteHeader({ minimal = false }: { minimal?: boolean }) {
  return (
    <header className="sticky top-0 z-40 border-b border-th-line/60 bg-th-page/85 px-4 pt-safe backdrop-blur-md sm:px-6">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4">
        <BrandLink />
        {!minimal && (
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
            {LINKS.map((l) => (
              <Link key={l.href} href={l.href} className={`rounded-full px-3 py-2 text-[13px] font-medium text-th-muted transition-colors hover:text-th-ink ${l.hideInApp ? HIDE_IN_APP : ""}`}>
                {l.label}
              </Link>
            ))}
          </nav>
        )}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <ThemeToggle />
          <Link href="/login" className="hidden rounded-full px-3 py-2 text-[13px] font-medium text-th-ink hover:bg-th-raised sm:inline-flex">
            Sign in
          </Link>
          <Link href="/signup" className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-th-brand px-4 py-2 text-[13px] font-semibold text-th-on-brand transition-colors hover:bg-th-brand-hover">
            <span className="sm:hidden">Try free</span>
            <span className="hidden sm:inline">Start free trial</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
          {!minimal && <MobileMenu links={LINKS} />}
        </div>
      </div>
    </header>
  );
}
