/**
 * The landlord menu: what's in it, how it's grouped, and which item is lit up
 * for a page. Pure data — no database or React — so it can be unit tested.
 *
 * Related pages share one menu item and show as tabs at the top of the page
 * (Collections, Utilities, Leases & repairs, Messages, Reminders, Reports). Page addresses
 * didn't change, so old links, emails and bookmarks still work.
 */
import type { FeatureKey } from "@/lib/features";

export type NavIcon =
  | "home" | "properties" | "tenants" | "maintenance" | "listings" | "collection" | "utilities"
  | "communicate" | "reminders" | "analytics" | "reports" | "settings" | "help";

/** One page inside a menu item, shown as a tab at the top. */
export interface NavTab {
  id: string;
  label: string;
  href: string;
  /** Hidden when this feature is switched off in Settings › Features. */
  feature?: FeatureKey;
  /** Additional permission, separate from the owner feature switch. */
  requires?: FeatureKey;
  /** Other main pages that belong to this tab. */
  also?: string[];
}

export interface NavItem {
  id: string;
  label: string;
  /** Page it opens. With tabs, the first tab that's switched on is used. */
  href: string;
  icon: NavIcon;
  feature?: FeatureKey;
  also?: string[];
  tabs?: NavTab[];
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
      {
        id: "maintenance", label: "Leases & repairs", href: "/dashboard/operations", icon: "maintenance",
        tabs: [
          { id: "moves", label: "Move-in / move-out", href: "/dashboard/operations", feature: "operations", also: ["/dashboard/operations/tenancies", "/dashboard/operations/checklists"] },
          { id: "contracts", label: "Contracts", href: "/dashboard/contracts", feature: "contracts" },
          { id: "repairs", label: "Repairs", href: "/dashboard/operations/maintenance", feature: "operations" },
        ],
      },
      { id: "listings", label: "Listings", href: "/dashboard/listings", icon: "listings", feature: "listings" },
    ],
  },
  {
    id: "money", label: "Money",
    items: [
      {
        id: "collection", label: "Collections", href: "/dashboard/unpaid", icon: "collection",
        tabs: [
          { id: "unpaid", label: "Outstanding", href: "/dashboard/unpaid" },
          { id: "payments", label: "Payment history", href: "/dashboard/payments" },
          { id: "tenant-reports", label: "Tenant reports", href: "/dashboard/tenant-reports" },
          { id: "statements", label: "Statements & billing", href: "/dashboard/collections", feature: "collections", requires: "statement-billing", also: ["/dashboard/collections/statements", "/dashboard/collections/settings"] },
        ],
      },
      {
        id: "utilities", label: "Utilities", href: "/dashboard/collections/water", icon: "utilities",
        tabs: [
          { id: "water", label: "Water", href: "/dashboard/collections/water", feature: "collections" },
          { id: "electric", label: "Electricity", href: "/dashboard/collections/electric-bill", feature: "collections", also: ["/dashboard/collections/electricity", "/dashboard/collections/veco"] },
          { id: "expenses", label: "Expenses", href: "/dashboard/operations/expenses", feature: "operations" },
          { id: "petty-cash", label: "Petty cash", href: "/dashboard/operations/petty-cash", feature: "operations" },
          { id: "building-bills", label: "Property bills", href: "/dashboard/operations/utilities", feature: "operations" },
        ],
      },
    ],
  },
  {
    id: "contact", label: "Contact tenants",
    items: [
      {
        id: "communicate", label: "Messages", href: "/dashboard/operations/inbox", icon: "communicate",
        tabs: [
          { id: "messages", label: "Private messages", href: "/dashboard/operations/inbox", feature: "operations" },
          { id: "chats", label: "Group chats", href: "/dashboard/channels", feature: "channels" },
          { id: "announcements", label: "Announcements", href: "/dashboard/operations/announcements", feature: "operations" },
        ],
      },
      {
        id: "reminders", label: "Reminders", href: "/dashboard/automations", icon: "reminders",
        tabs: [
          { id: "automations", label: "Custom reminders", href: "/dashboard/automations", feature: "automations" },
          { id: "workflows", label: "Follow-up sequences", href: "/dashboard/workflows", feature: "workflows" },
          { id: "built-in", label: "Built-in schedules", href: "/dashboard/reminders", feature: "reminders" },
        ],
      },
    ],
  },
  {
    id: "insights", label: "Insights",
    items: [
      {
        id: "reports", label: "Reports", href: "/dashboard/analytics", icon: "reports",
        tabs: [
          { id: "income-overview", label: "Income overview", href: "/dashboard/analytics" },
          { id: "report-exports", label: "Reports & exports", href: "/dashboard/operations/reports", feature: "operations" },
        ],
      },
    ],
  },
];

/** Always at the bottom of the menu. */
export const NAV_FOOTER: NavItem[] = [
  { id: "settings", label: "Settings", href: "/dashboard/settings", icon: "settings", also: ["/dashboard/messages", "/dashboard/billing"] },
  { id: "help", label: "Help", href: "/dashboard/help", icon: "help" },
];

/** Bottom bar on phones, beside Menu. Items an account switched off are left out. */
export const BOTTOM_BAR = ["home", "tenants", "collection", "communicate"];

function resolve(item: NavItem, off: ReadonlySet<string>): NavItem | null {
  if (item.feature && off.has(item.feature)) return null;
  if (!item.tabs) return item;
  const tabs = item.tabs.filter((t) => (!t.feature || !off.has(t.feature)) && (!t.requires || !off.has(t.requires)));
  return tabs.length ? { ...item, tabs, href: tabs[0].href } : null;
}

/** The groups this account sees, without switched-off items or empty groups. */
export function visibleGroups(off: ReadonlySet<string>): NavGroup[] {
  return NAV_GROUPS
    .map((g) => ({ ...g, items: g.items.map((i) => resolve(i, off)).filter((i): i is NavItem => !!i) }))
    .filter((g) => g.items.length > 0);
}

/** Every main page of an item: its own, its tabs' and their close relatives. */
function pagesOf(item: NavItem | NavTab): string[] {
  const tabs = "tabs" in item && item.tabs ? item.tabs.flatMap(pagesOf) : [];
  return [item.href, ...(item.also ?? []), ...tabs];
}

const covers = (base: string, path: string) => path === base || path.startsWith(`${base}/`);

/** Id of the menu item (or tab) a page belongs to: the closest match wins. */
export function activeItemId(pathname: string, items: (NavItem | NavTab)[]): string | null {
  let best: { id: string; length: number } | null = null;
  for (const item of items) {
    for (const base of pagesOf(item)) {
      const hit = base === "/dashboard" ? pathname === base : covers(base, pathname);
      if (hit && (!best || base.length > best.length)) best = { id: item.id, length: base.length };
    }
  }
  return best?.id ?? null;
}

/** A main menu page or one of its tabs: no Back button needed there. */
export function isMenuPage(pathname: string, items: NavItem[]): boolean {
  return items.some((i) => pagesOf(i).includes(pathname));
}

/** Tabs to show on a page. None inside a record (one contract, one chat). */
export function tabsFor(pathname: string, off: ReadonlySet<string>): { label: string; tabs: NavTab[]; active: string | null } | null {
  const items = visibleGroups(off).flatMap((g) => g.items);
  const item = items.find((i) => i.tabs && pagesOf(i).includes(pathname));
  if (!item?.tabs || item.tabs.length < 2) return null;
  return { label: item.label, tabs: item.tabs, active: activeItemId(pathname, item.tabs) };
}

const MOVE_TABS = [
  { key: "overview", label: "Overview", path: "/dashboard/operations" },
  { key: "tenancies", label: "Tenancies", path: "/dashboard/operations/tenancies" },
  { key: "checklists", label: "Checklists", path: "/dashboard/operations/checklists" },
];

/** Smaller tabs inside Move-in / move-out. */
export function opsTabs(active: string) {
  return MOVE_TABS.some((t) => t.key === active) ? MOVE_TABS : [];
}

