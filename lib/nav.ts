/**
 * The landlord menu: what's in it, how it's grouped, and which item is lit up
 * for a page. Pure data — no database or React — so it can be unit tested.
 *
 * Everyday pages sit one tap away under a plain-word heading. Pages that used
 * to be tabs inside "Operations" now have their own place here; their
 * addresses didn't change, so old links, emails and bookmarks still work.
 */
import type { FeatureKey } from "@/lib/features";

export type NavIcon =
  | "home" | "properties" | "tenants" | "contracts" | "moves" | "repairs" | "listings"
  | "payments" | "unpaid" | "utilities" | "expenses"
  | "messages" | "chats" | "reminders" | "analytics" | "reports" | "settings" | "help";

export interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: NavIcon;
  /** Hidden when this feature is switched off in Settings › Features. */
  feature?: FeatureKey;
  /** Other pages that belong to this item. */
  also?: string[];
  /** Used in order when `feature` is off but one of these is still on. */
  fallback?: { feature: FeatureKey; href: string }[];
}

export interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

export const HOME: NavItem = { id: "home", label: "Home", href: "/dashboard", icon: "home" };

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "manage", label: "Manage",
    items: [
      { id: "properties", label: "Properties", href: "/dashboard/properties", icon: "properties", also: ["/dashboard/units"] },
      { id: "tenants", label: "Tenants", href: "/dashboard/tenants", icon: "tenants" },
      { id: "contracts", label: "Contracts", href: "/dashboard/contracts", icon: "contracts", feature: "contracts" },
      { id: "moves", label: "Move-ins & outs", href: "/dashboard/operations", icon: "moves", feature: "operations" },
      { id: "repairs", label: "Repairs", href: "/dashboard/operations/maintenance", icon: "repairs", feature: "operations" },
      { id: "listings", label: "Listings", href: "/dashboard/listings", icon: "listings", feature: "listings" },
    ],
  },
  {
    id: "money", label: "Rent & money",
    items: [
      { id: "payments", label: "Payments", href: "/dashboard/payments", icon: "payments", also: ["/dashboard/collections"] },
      { id: "unpaid", label: "Who hasn't paid", href: "/dashboard/unpaid", icon: "unpaid" },
      {
        id: "utilities", label: "Water & electric", href: "/dashboard/collections/water", icon: "utilities", feature: "collections",
        also: ["/dashboard/collections/electric-bill", "/dashboard/collections/electricity", "/dashboard/collections/veco"],
      },
      {
        id: "expenses", label: "Expenses", href: "/dashboard/operations/expenses", icon: "expenses", feature: "operations",
        also: ["/dashboard/operations/petty-cash", "/dashboard/operations/utilities"],
      },
    ],
  },
  {
    id: "communicate", label: "Communicate",
    items: [
      { id: "messages", label: "Messages", href: "/dashboard/operations/inbox", icon: "messages", feature: "operations", also: ["/dashboard/operations/announcements"] },
      { id: "chats", label: "Group chats", href: "/dashboard/channels", icon: "chats", feature: "channels" },
      {
        id: "reminders", label: "Reminders", href: "/dashboard/automations", icon: "reminders", feature: "automations",
        also: ["/dashboard/workflows", "/dashboard/reminders"],
        fallback: [{ feature: "workflows", href: "/dashboard/workflows" }, { feature: "reminders", href: "/dashboard/reminders" }],
      },
    ],
  },
  {
    id: "insights", label: "Insights",
    items: [
      { id: "analytics", label: "Analytics", href: "/dashboard/analytics", icon: "analytics" },
      { id: "reports", label: "Reports", href: "/dashboard/operations/reports", icon: "reports", feature: "operations" },
    ],
  },
];

/** Always at the bottom of the menu. */
export const NAV_FOOTER: NavItem[] = [
  { id: "settings", label: "Settings", href: "/dashboard/settings", icon: "settings", also: ["/dashboard/messages", "/dashboard/billing"] },
  { id: "help", label: "Help", href: "/dashboard/help", icon: "help" },
];

/** Bottom bar on phones. Core pages only, so it never changes shape. */
export const BOTTOM_BAR: { id: string; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "tenants", label: "Tenants" },
  { id: "payments", label: "Payments" },
  { id: "unpaid", label: "Unpaid" },
];

function resolve(item: NavItem, off: ReadonlySet<string>): NavItem | null {
  if (!item.feature || !off.has(item.feature)) return item;
  const alt = item.fallback?.find((f) => !off.has(f.feature));
  return alt ? { ...item, href: alt.href } : null;
}

/** The groups this account sees, without switched-off items or empty groups. */
export function visibleGroups(off: ReadonlySet<string>): NavGroup[] {
  return NAV_GROUPS
    .map((g) => ({ ...g, items: g.items.map((i) => resolve(i, off)).filter((i): i is NavItem => !!i) }))
    .filter((g) => g.items.length > 0);
}

const covers = (base: string, path: string) => path === base || path.startsWith(`${base}/`);

/** Id of the menu item a page belongs to: the closest (longest) match wins. */
export function activeItemId(pathname: string, items: NavItem[]): string | null {
  let best: { id: string; length: number } | null = null;
  for (const item of items) {
    for (const base of [item.href, ...(item.also ?? [])]) {
      const hit = base === "/dashboard" ? pathname === base : covers(base, pathname);
      if (hit && (!best || base.length > best.length)) best = { id: item.id, length: base.length };
    }
  }
  return best?.id ?? null;
}

/** A main menu page (or one of its tabs): no Back button needed there. */
export function isMenuPage(pathname: string, items: NavItem[]): boolean {
  return items.some((i) => i.href === pathname || i.also?.includes(pathname));
}

export type OpsTab = "overview" | "tenancies" | "checklists" | "inbox" | "announcements" | "expenses" | "petty-cash" | "utilities" | "maintenance" | "reports";

const OPS_TABS: { key: OpsTab; label: string; path: string }[][] = [
  [
    { key: "overview", label: "Overview", path: "/dashboard/operations" },
    { key: "tenancies", label: "Tenancies", path: "/dashboard/operations/tenancies" },
    { key: "checklists", label: "Checklists", path: "/dashboard/operations/checklists" },
  ],
  [
    { key: "inbox", label: "Private messages", path: "/dashboard/operations/inbox" },
    { key: "announcements", label: "Announcements", path: "/dashboard/operations/announcements" },
  ],
  [
    { key: "expenses", label: "Expenses", path: "/dashboard/operations/expenses" },
    { key: "petty-cash", label: "Petty cash", path: "/dashboard/operations/petty-cash" },
    { key: "utilities", label: "Building utility bills", path: "/dashboard/operations/utilities" },
  ],
];

/** Tabs beside a page: only its close relatives. None for Repairs and Reports. */
export function opsTabs(active: string) {
  return OPS_TABS.find((set) => set.some((t) => t.key === active)) ?? [];
}
