// Landlord menu: grouping, tabs, switched-off features and what's lit up.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { activeItemId, BOTTOM_BAR, HOME, isMenuPage, NAV_FOOTER, NAV_GROUPS, opsTabs, tabsFor, visibleGroups } from "../lib/nav";

const none = new Set<string>();
const all = [HOME, ...visibleGroups(none).flatMap((g) => g.items), ...NAV_FOOTER];
const page = (href: string) => existsSync(`app${href}/page.tsx`);
const item = (id: string, off: string[] = []) => visibleGroups(new Set(off)).flatMap((g) => g.items).find((i) => i.id === id);

describe("menu", () => {
  test("every item and tab opens a page that exists", () => {
    for (const i of all) for (const x of [i, ...(i.tabs ?? [])]) for (const h of [x.href, ...(x.also ?? [])]) assert.ok(page(h), `${x.id}: ${h}`);
    for (const t of opsTabs("overview")) assert.ok(page(t.path), t.path);
  });
  test("related pages share one item", () => {
    const tabs = (id: string) => item(id)?.tabs?.map((t) => t.id);
    assert.deepEqual(tabs("collection"), ["unpaid", "payments", "tenant-reports", "statements"]);
    assert.deepEqual(tabs("utilities"), ["water", "electric", "expenses", "petty-cash", "building-bills"]);
    assert.deepEqual(tabs("maintenance"), ["moves", "contracts", "repairs"]);
    assert.deepEqual(tabs("reports"), ["income-overview", "report-exports"]);
    assert.deepEqual(tabs("communicate"), ["messages", "chats", "announcements"]);
  });
  test("ids are unique and the bottom bar uses real items", () => {
    const ids = [HOME, ...NAV_GROUPS.flatMap((g) => g.items), ...NAV_FOOTER].flatMap((i) => [i.id, ...(i.tabs ?? []).map((t) => t.id)]);
    assert.equal(new Set(ids).size, ids.length);
    for (const b of BOTTOM_BAR) assert.ok(all.some((i) => i.id === b), b);
  });
  test("the closest match is lit up", () => {
    const at = (p: string) => activeItemId(p, all);
    const want: Record<string, string> = {
      "/dashboard": "home", "/dashboard/units/abc": "properties", "/dashboard/contracts/c1": "maintenance",
      "/dashboard/operations/moveouts/m1": "maintenance", "/dashboard/operations/maintenance/r1": "maintenance",
      "/dashboard/operations/inbox/t1": "communicate", "/dashboard/channels/c1": "communicate",
      "/dashboard/operations/petty-cash": "utilities", "/dashboard/collections/veco": "utilities",
      "/dashboard/collections/tenants/t1": "collection", "/dashboard/payments": "collection", "/dashboard/tenant-reports": "collection",
      "/dashboard/analytics": "reports", "/dashboard/analytics/rent": "reports", "/dashboard/operations/reports": "reports", "/dashboard/workflows/w1": "reminders", "/dashboard/messages": "settings",
    };
    for (const [p, id] of Object.entries(want)) assert.equal(at(p), id, p);
  });
  test("tabs show on main pages with the right one lit, not inside a record", () => {
    assert.equal(tabsFor("/dashboard/collections/water", none)?.active, "water");
    assert.equal(tabsFor("/dashboard/collections/settings", none)?.active, "statements");
    assert.equal(tabsFor("/dashboard/operations/tenancies", none)?.active, "moves");
    assert.equal(tabsFor("/dashboard/operations/maintenance", none)?.active, "repairs");
    assert.equal(tabsFor("/dashboard/analytics", none)?.active, "income-overview");
    assert.equal(tabsFor("/dashboard/operations/reports", none)?.active, "report-exports");
    assert.equal(tabsFor("/dashboard/contracts/c1", none), null);
    assert.equal(tabsFor("/dashboard/tenants", none), null);
  });
  test("Back shows inside a record, not on tabs", () => {
    assert.equal(isMenuPage("/dashboard/operations/announcements", all), true);
    assert.equal(isMenuPage("/dashboard/contracts/c1", all), false);
  });
  test("switched-off features drop their tabs; an item with none left goes away", () => {
    assert.equal(item("maintenance", ["operations"])?.href, "/dashboard/contracts");
    assert.equal(item("utilities", ["collections"])?.href, "/dashboard/operations/expenses");
    assert.equal(item("utilities", ["collections", "operations"]), undefined);
    assert.equal(item("reminders", ["automations"])?.href, "/dashboard/workflows");
    assert.equal(item("collection", ["collections"])?.tabs?.length, 3);
    assert.deepEqual(item("collection", ["statement-billing"])?.tabs?.map((t) => t.id), ["unpaid", "payments", "tenant-reports"]);
    assert.deepEqual(item("utilities", ["statement-billing"])?.tabs?.map((t) => t.id), ["water", "electric", "expenses", "petty-cash", "building-bills"]);
    assert.equal(tabsFor("/dashboard/collections", new Set(["statement-billing"])), null);
    assert.equal(item("reports", ["operations"])?.href, "/dashboard/analytics");
    assert.equal(tabsFor("/dashboard/analytics", new Set(["operations"])), null);
  });
});

