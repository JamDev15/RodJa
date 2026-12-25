"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { Home, CreditCard, Wrench, Bell, LogOut, ArrowLeft, FileText, MessagesSquare, History } from "lucide-react";
import { cn } from "@/lib/utils";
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

      {/* Bottom nav */}
      <nav className="fixed bottom-0 left-0 right-0 z-50 border-t border-th-line bg-th-surface pb-safe">
        <div className="max-w-lg mx-auto flex">
          {items.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || ((href === "/tenant/billing" || href === "/tenant/chat") && pathname.startsWith(href));
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex min-w-0 flex-1 flex-col items-center gap-1 py-2.5 text-[11px] min-[360px]:text-xs transition-colors",
                  active ? "text-th-brand font-medium" : "text-th-faint hover:text-th-ink"
                )}
              >
                <span className="relative">
                  <Icon className="h-5 w-5" />
                  {href === "/tenant/chat" && chatUnread > 0 && !pathname.startsWith("/tenant/chat") && (
                    <span className="absolute -right-2 -top-1.5 min-w-4 rounded-full bg-th-danger px-1 text-[10px] font-semibold leading-4 text-white" aria-label={`${chatUnread} unread`}>
                      {chatUnread > 9 ? "9+" : chatUnread}
                    </span>
                  )}
                </span>
                {label}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
