"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  LayoutDashboard, Building2, Users, CreditCard,
  Settings, LogOut, ChevronRight, Globe, Home, HelpCircle, Menu, X, ArrowLeft,
  Zap, FileSignature, ClipboardList, MessagesSquare, BarChart3 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/public/theme-toggle";
import { useSmartBack } from "@/components/smart-back";

// A menu item can cover more than one page (e.g. Payments + Collections,
// Automations + Workflows); `alt` is used when the main page is switched off.
type NavItem = { href: string; label: string; icon: typeof Home; also?: string[]; alt?: string };

const navItems: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/properties", label: "Properties", icon: Building2 },
  { href: "/dashboard/tenants", label: "Tenants", icon: Users },
  { href: "/dashboard/payments", label: "Payments", icon: CreditCard, also: ["/dashboard/collections"] },
  // Money in by month, per-bill pages, exports and the monthly report.
  { href: "/dashboard/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/dashboard/operations", label: "Operations", icon: ClipboardList },
  { href: "/dashboard/contracts", label: "Contracts", icon: FileSignature },
  { href: "/dashboard/channels", label: "Channels", icon: MessagesSquare },
  { href: "/dashboard/automations", label: "Automations", icon: Zap, also: ["/dashboard/workflows", "/dashboard/reminders"], alt: "/dashboard/workflows" },
  { href: "/dashboard/listings", label: "Listings", icon: Globe },
  // Settings also holds Message history and Billing & plan. Reminders live under Automations.
  { href: "/dashboard/settings", label: "Settings", icon: Settings, also: ["/dashboard/messages", "/dashboard/billing"] },
  { href: "/dashboard/help", label: "Help", icon: HelpCircle },
];

interface SidebarProps {
  accountName?: string;
  /** Menu items for features switched off in Settings › Features. */
  hiddenHrefs?: string[];
  /** Unread counts shown next to menu items, by href. */
  badges?: Record<string, number>;
}

export function Sidebar({ accountName, hiddenHrefs = [], badges = {} }: SidebarProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  // Back only on pages inside a section (a tenant, a contract, a sub-tab),
  // never on the main menu pages themselves.
  const isTopLevel = navItems.some((i) => i.href === pathname || i.also?.includes(pathname));
  const goBack = useSmartBack("/dashboard");

  return (
    <>
      {/* Mobile top bar */}
      <div className="fixed top-0 left-0 right-0 z-30 border-b border-th-line bg-th-surface pt-safe lg:hidden">
        <div className="flex h-14 items-center justify-between px-4">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center">
            {!isTopLevel && (
              <button
                onClick={goBack}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-th-muted hover:bg-th-raised hover:text-th-ink"
                aria-label="Go back"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            )}
          </div>
          <Link href="/dashboard" className="flex items-center gap-2" aria-label="TenantHub home">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-th-brand">
              <Home className="h-4 w-4 text-th-on-brand" />
            </div>
            <p className="text-sm font-bold text-th-ink">TenantHub</p>
          </Link>
        </div>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <button
            onClick={() => setOpen(true)}
            className="relative flex h-9 w-9 items-center justify-center rounded-lg text-th-muted hover:bg-th-raised hover:text-th-ink"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
            {Object.values(badges).some((n) => n > 0) && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-th-danger" aria-hidden="true" />}
          </button>
        </div>
        </div>
      </div>

      {/* Backdrop (mobile only, while drawer is open) */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          "fixed left-0 top-0 z-50 flex h-dvh w-64 max-w-[85vw] flex-col border-r border-th-line bg-th-surface pt-safe pb-safe transition-transform duration-200 lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {/* Logo */}
        <div className="flex items-center justify-between gap-3 px-6 py-5 border-b border-th-line">
          <Link href="/dashboard" onClick={() => setOpen(false)} className="flex items-center gap-3" aria-label="TenantHub home">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-th-brand">
              <Home className="h-4 w-4 text-th-on-brand" />
            </div>
            <div>
              <p className="text-sm font-bold text-th-ink">TenantHub</p>
              {accountName && <p className="text-xs text-th-faint truncate max-w-[120px]">{accountName}</p>}
            </div>
          </Link>
          <button
            onClick={() => setOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-th-muted hover:bg-th-raised hover:text-th-ink lg:hidden"
            aria-label="Close menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto p-3 space-y-0.5">
          {navItems
            .map((item) => (hiddenHrefs.includes(item.href) && item.alt && !hiddenHrefs.includes(item.alt) ? { ...item, href: item.alt } : item))
            .filter((item) => !hiddenHrefs.includes(item.href))
            .map(({ href, label, icon: Icon, also }) => {
            const active = pathname === href || (href !== "/dashboard" && pathname.startsWith(href)) || !!also?.some((a) => pathname.startsWith(a));
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors group",
                  active
                    ? "bg-th-brand-soft text-th-brand font-medium"
                    : "text-th-muted hover:bg-th-raised hover:text-th-ink"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {label}
                {badges[href] ? (
                  <span className="ml-auto rounded-full bg-th-brand px-1.5 py-0.5 text-[10px] font-semibold leading-none text-th-on-brand" aria-label={href === "/dashboard/payments" ? `${badges[href]} waiting for approval` : href === "/dashboard/operations" ? `${badges[href]} new repair requests` : `${badges[href]} unread`}>
                    {badges[href] > 99 ? "99+" : badges[href]}
                  </span>
                ) : active ? <ChevronRight className="ml-auto h-3 w-3" /> : null}
              </Link>
            );
          })}
        </nav>

        {/* Sign out */}
        <div className="flex items-center gap-1 p-3 border-t border-th-line">
          <button
            onClick={() => signOut({ callbackUrl: "/login" })}
            className="flex flex-1 items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-th-muted hover:bg-th-raised hover:text-th-danger transition-colors"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
          <ThemeToggle className="hidden lg:inline-flex" />
        </div>
      </aside>
    </>
  );
}
