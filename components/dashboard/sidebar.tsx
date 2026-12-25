"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  ArrowLeft, BarChart3, BellRing, Building2, ChevronDown, CreditCard, Droplets, FileBarChart, Globe,
  HelpCircle, Home, LayoutDashboard, LogOut, Menu, MessagesSquare, Settings, Users, Wrench, X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { activeItemId, BOTTOM_BAR, HOME, isMenuPage, NAV_FOOTER, visibleGroups, type NavIcon, type NavItem } from "@/lib/nav";
import { ThemeToggle } from "@/components/public/theme-toggle";
import { TextSizeToggle } from "@/components/public/text-size-toggle";
import { useSmartBack } from "@/components/smart-back";

const ICONS: Record<NavIcon, LucideIcon> = {
  home: LayoutDashboard, properties: Building2, tenants: Users, maintenance: Wrench, listings: Globe, collection: CreditCard,
  utilities: Droplets, communicate: MessagesSquare, reminders: BellRing, analytics: BarChart3, reports: FileBarChart,
  settings: Settings, help: HelpCircle,
};

const BADGE_TEXT: Record<string, string> = { collection: "payments waiting for approval", maintenance: "new repair requests" };

// Groups the person folded away, remembered on this device.
const FOLD_KEY = "th-menu-folded";
const FOLD_EVENT = "tenanthub:menu-folded";
let foldedFallback = "";
function readFolded() {
  try {
    return localStorage.getItem(FOLD_KEY) ?? "";
  } catch {
    return foldedFallback;
  }
}
function writeFolded(value: string) {
  foldedFallback = value;
  try {
    localStorage.setItem(FOLD_KEY, value);
  } catch {}
  window.dispatchEvent(new Event(FOLD_EVENT));
}
function subscribeFolded(cb: () => void) {
  window.addEventListener(FOLD_EVENT, cb);
  return () => window.removeEventListener(FOLD_EVENT, cb);
}

function CountBadge({ id, count, className }: { id: string; count: number; className?: string }) {
  return (
    <span className={cn("rounded-full bg-th-danger px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white dark:text-th-on-brand", className)} aria-label={`${count} ${BADGE_TEXT[id] ?? "unread"}`}>
      {count > 99 ? "99+" : count}
    </span>
  );
}

function MenuLink({ item, active, badge, onClick }: { item: NavItem; active: boolean; badge?: number; onClick: () => void }) {
  const Icon = ICONS[item.icon];
  return (
    <Link
      href={item.href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm transition-colors lg:min-h-8",
        active ? "bg-th-brand-soft font-semibold text-th-brand" : "text-th-ink/80 hover:bg-th-raised hover:text-th-ink",
      )}
    >
      <Icon className={cn("h-[18px] w-[18px] shrink-0", active ? "text-th-brand" : "text-th-muted")} aria-hidden />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {badge ? <CountBadge id={item.id} count={badge} /> : null}
    </Link>
  );
}

interface SidebarProps {
  accountName?: string;
  /** Features switched off in Settings › Features. */
  off?: string[];
  /** Counts by tab id (see lib/nav.ts); a menu item shows its tabs added up. */
  badges?: Record<string, number>;
}

export function Sidebar({ accountName, off = [], badges: tabBadges = {} }: SidebarProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const foldedRaw = useSyncExternalStore(subscribeFolded, readFolded, () => "");
  const folded = new Set(foldedRaw.split(",").filter(Boolean));
  const groups = visibleGroups(new Set(off));
  const all = [HOME, ...groups.flatMap((g) => g.items), ...NAV_FOOTER];
  const activeId = activeItemId(pathname, all);
  const badges: Record<string, number> = Object.fromEntries(all.map((i) => [i.id, (i.tabs ?? []).reduce((n, t) => n + (tabBadges[t.id] ?? 0), 0)]));
  const bar = BOTTOM_BAR.flatMap((id) => all.find((i) => i.id === id) ?? []);
  // Back only on pages inside a section (a tenant, a contract), never on the
  // main menu pages themselves.
  const showBack = !isMenuPage(pathname, all);
  const goBack = useSmartBack("/dashboard");
  const close = () => setOpen(false);
  // Counts not already on the bottom bar show as a dot on Menu.
  const menuDot = Object.entries(badges).some(([id, n]) => n > 0 && !BOTTOM_BAR.includes(id));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function toggleGroup(id: string) {
    const next = new Set(folded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    writeFolded([...next].join(","));
  }

  return (
    <>
      {/* Phone: top bar */}
      <div className="fixed left-0 right-0 top-0 z-30 border-b border-th-line bg-th-surface pt-safe lg:hidden">
        <div className="flex h-14 items-center justify-between gap-2 px-4">
          <div className="flex min-w-0 items-center gap-2">
            {showBack && (
              <button onClick={goBack} className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-th-muted hover:bg-th-raised hover:text-th-ink" aria-label="Go back">
                <ArrowLeft className="h-5 w-5" />
              </button>
            )}
            <Link href="/dashboard" className="flex min-w-0 items-center gap-2" aria-label="TenantHub home">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-th-brand">
                <Home className="h-4 w-4 text-th-on-brand" />
              </span>
              <span className="truncate text-sm font-bold text-th-ink">TenantHub</span>
            </Link>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <TextSizeToggle />
            <ThemeToggle />
          </div>
        </div>
      </div>

      {/* Phone: bottom bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 border-t border-th-line bg-th-surface pb-safe lg:hidden" aria-label="Main pages">
        <div className="mx-auto flex max-w-lg">
          {bar.map((item) => {
            const { id, label } = item;
            const Icon = ICONS[item.icon];
            const active = activeId === id;
            return (
              <Link key={id} href={item.href} aria-current={active ? "page" : undefined} className={cn("flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px]", active ? "font-semibold text-th-brand" : "text-th-muted")}>
                <span className="relative">
                  <Icon className="h-5 w-5" aria-hidden />
                  {badges[id] ? <CountBadge id={id} count={badges[id]} className="absolute -right-3 -top-1.5" /> : null}
                </span>
                {label}
              </Link>
            );
          })}
          <button type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-controls="main-menu" className="flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] text-th-muted">
            <span className="relative">
              <Menu className="h-5 w-5" aria-hidden />
              {menuDot && <span className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-th-danger" aria-hidden />}
            </span>
            Menu
          </button>
        </div>
      </nav>

      {open && <div className="fixed inset-0 z-40 bg-black/60 lg:hidden" onClick={close} aria-hidden="true" />}

      <aside
        id="main-menu"
        className={cn(
          "fixed left-0 top-0 z-50 flex h-dvh w-64 max-w-[85vw] flex-col border-r border-th-line bg-th-surface pt-safe pb-safe transition-[transform,visibility] duration-200 lg:visible lg:translate-x-0",
          open ? "visible translate-x-0" : "invisible -translate-x-full",
        )}
      >
        <div className="flex items-center justify-between gap-2 px-5 pb-2 pt-4">
          <Link href="/dashboard" onClick={close} className="flex min-w-0 items-center gap-3" aria-label="TenantHub home">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-th-brand">
              <Home className="h-4 w-4 text-th-on-brand" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold text-th-ink">TenantHub</span>
              {accountName && <span className="block truncate text-xs text-th-muted">{accountName}</span>}
            </span>
          </Link>
          <button onClick={close} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-th-muted hover:bg-th-raised hover:text-th-ink lg:hidden" aria-label="Close menu">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-3" aria-label="Menu">
          <MenuLink item={HOME} active={activeId === "home"} onClick={close} />
          {groups.map((g) => {
            const shut = folded.has(g.id);
            const hiddenCount = shut ? g.items.reduce((n, i) => n + (badges[i.id] ?? 0), 0) : 0;
            // The page you're on stays visible even when its group is folded.
            const items = shut ? g.items.filter((i) => i.id === activeId) : g.items;
            return (
              <div key={g.id} className="mt-3 lg:mt-2">
                <button
                  type="button"
                  onClick={() => toggleGroup(g.id)}
                  aria-expanded={!shut}
                  className="flex min-h-9 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-th-muted hover:text-th-ink lg:min-h-7"
                >
                  <span className="flex-1">{g.label}</span>
                  {hiddenCount > 0 && <CountBadge id={g.id} count={hiddenCount} />}
                  <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", shut && "-rotate-90")} aria-hidden />
                </button>
                {items.map((item) => (
                  <MenuLink key={item.id} item={item} active={activeId === item.id} badge={badges[item.id]} onClick={close} />
                ))}
              </div>
            );
          })}
        </nav>

        <div className="border-t border-th-line p-3 lg:py-2">
          {NAV_FOOTER.map((item) => (
            <MenuLink key={item.id} item={item} active={activeId === item.id} onClick={close} />
          ))}
          <div className="flex items-center gap-1">
            <button
              onClick={() => signOut({ callbackUrl: "/login" })}
              className="flex min-h-11 flex-1 items-center gap-3 rounded-lg px-3 text-sm text-th-ink/80 transition-colors hover:bg-th-raised hover:text-th-danger lg:min-h-8"
            >
              <LogOut className="h-[18px] w-[18px] text-th-muted" aria-hidden />
              Sign out
            </button>
            <TextSizeToggle className="hidden lg:inline-flex" />
            <ThemeToggle className="hidden lg:inline-flex" />
          </div>
        </div>
      </aside>
    </>
  );
}
