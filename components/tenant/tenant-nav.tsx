"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { Home, CreditCard, Wrench, Bell, LogOut, ArrowLeft, FileText, MessagesSquare, History, Ellipsis } from "lucide-react";
import { cn } from "@/lib/utils";
import { PillNav } from "@/components/public/pill-nav";
import { ThemeToggle } from "@/components/public/theme-toggle";
import { TextSizeToggle } from "@/components/public/text-size-toggle";
import { useSmartBack } from "@/components/smart-back";

const navItems = [
  { href: "/tenant/dashboard", label: "Home", icon: Home },
  { href: "/tenant/pay", label: "Pay", icon: CreditCard },
  { href: "/tenant/documents", label: "Documents", icon: FileText },
  { href: "/tenant/maintenance", label: "Repairs", icon: Wrench },
  { href: "/tenant/notices", label: "Notices", icon: Bell },
  { href: "/tenant/history", label: "History", icon: History },
];

export function TenantNav({
  tenantName,
  billingEnabled = false,
  chatEnabled = false,
  chatUnread = 0,
}: {
  tenantName?: string;
  billingEnabled?: boolean;
  /** Show "Chat" (group chats and private messages). */
  chatEnabled?: boolean;
  chatUnread?: number;
}) {
  const pathname = usePathname();
  const base = billingEnabled
    ? navItems.map((i) => (i.href === "/tenant/pay" ? { ...i, href: "/tenant/billing", label: "Bills" } : i))
    : navItems;
  // Chat sits before Notices when the tenant is in a group chat.
  const items = chatEnabled
    ? base.flatMap((i) => (i.href === "/tenant/notices" ? [{ href: "/tenant/chat", label: "Chat", icon: MessagesSquare }, i] : [i]))
    : base;
  // Back only on pages inside a tab (a bill, a chat, a repair), not on the tabs themselves.
  const isTopLevel = items.some((i) => i.href === pathname) || pathname === "/tenant/pay";
  const goBack = useSmartBack("/tenant/dashboard");
  const [more, setMore] = useState(false);
  // Four everyday pages on the bar; Notices takes Chat's place when chat is off.
  const onBar = ["/tenant/dashboard", "/tenant/pay", "/tenant/billing", "/tenant/maintenance", chatEnabled ? "/tenant/chat" : "/tenant/notices"];
  const barItems = items.filter((i) => onBar.includes(i.href));
  const moreItems = items.filter((i) => !onBar.includes(i.href));
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  useEffect(() => {
    if (!more) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMore(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [more]);

  return (
    <>
      {/* Top header */}
      <header className="sticky top-0 z-40 flex items-center justify-between gap-3 px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] border-b border-th-line bg-th-surface">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center">
            {!isTopLevel && (
              <button
                onClick={goBack}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-th-muted hover:bg-th-raised hover:text-th-ink"
                aria-label="Go back"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
          </div>
          <Link href="/tenant/dashboard" className="flex min-w-0 items-center gap-2" aria-label="Home">
            <div className="h-7 w-7 shrink-0 rounded-full bg-th-brand flex items-center justify-center text-xs font-bold text-th-on-brand">
              {tenantName?.[0] ?? "T"}
            </div>
            <span className="min-w-0 truncate text-sm font-medium text-th-ink">{tenantName}</span>
          </Link>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <TextSizeToggle />
          <ThemeToggle />
          <button
            onClick={() => signOut({ callbackUrl: "/tenant/login" })}
            className="flex min-h-9 items-center gap-1.5 px-1 text-xs text-th-faint hover:text-th-ink transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </header>

      {/* More: the pages that don't fit on the bar */}
      {more && (
        <>
          <div className="fixed inset-0 z-40 bg-black/40" onClick={() => setMore(false)} aria-hidden="true" />
          <div id="tenant-more" className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md overflow-hidden rounded-3xl border border-th-line bg-th-surface p-2 th-shadow">
            {moreItems.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} onClick={() => setMore(false)} aria-current={isActive(href) ? "page" : undefined}
                className={cn("flex min-h-12 items-center gap-3 rounded-2xl px-4 text-sm", isActive(href) ? "bg-th-brand-soft font-semibold text-th-brand" : "text-th-ink hover:bg-th-raised")}>
                <Icon className="h-5 w-5 shrink-0 text-th-muted" aria-hidden /> {label}
              </Link>
            ))}
          </div>
        </>
      )}

      <PillNav
        label="Main pages"
        items={[
          ...barItems.map((i) => ({ key: i.href, label: i.label, icon: i.icon, href: i.href, active: !more && isActive(i.href), count: i.href === "/tenant/chat" && !pathname.startsWith("/tenant/chat") ? chatUnread : 0 })),
          { key: "more", label: "More", icon: Ellipsis, onClick: () => setMore((m) => !m), expanded: more, controls: "tenant-more", active: more || moreItems.some((i) => isActive(i.href)) },
        ]}
      />
    </>
  );
}
