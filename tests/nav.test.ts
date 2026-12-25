// Landlord menu: grouping, switched-off features and which item is lit up.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { activeItemId, BOTTOM_BAR, HOME, isMenuPage, NAV_FOOTER, NAV_GROUPS, opsTabs, visibleGroups } from "../lib/nav";

const all = [HOME, ...NAV_GROUPS.flatMap((g) => g.items), ...NAV_FOOTER];
const page = (href: string) => existsSync(`app${href}/page.tsx`);

describe("menu", () => {
  test("every item and tab opens a page that exists", () => {
    for (const i of all) for (const h of [i.href, ...(i.also ?? []), ...(i.fallback ?? []).map((f) => f.href)]) assert.ok(page(h), `${i.id}: ${h}`);
    for (const k of ["overview", "inbox", "expenses"]) for (const t of opsTabs(k)) assert.ok(page(t.path), t.path);
  });
  test("ids are unique and the bottom bar only uses always-on pages", () => {
    assert.equal(new Set(all.map((i) => i.id)).size, all.length);
    for (const b of BOTTOM_BAR) {
      const item = all.find((i) => i.id === b.id);
      assert.ok(item && !item.feature, b.id);
    }
  });
  test("the closest match is lit up, and only one", () => {
    const at = (p: string) => activeItemId(p, all);
    assert.equal(at("/dashboard"), "home");
    assert.equal(at("/dashboard/units/abc"), "properties");
    assert.equal(at("/dashboard/operations"), "moves");
    assert.equal(at("/dashboard/operations/tenancies/t1"), "moves");
    assert.equal(at("/dashboard/operations/moveouts/m1"), "moves");
    assert.equal(at("/dashboard/operations/maintenance/r1"), "repairs");
    assert.equal(at("/dashboard/operations/announcements"), "messages");
    assert.equal(at("/dashboard/operations/petty-cash"), "expenses");
    assert.equal(at("/dashboard/operations/reports"), "reports");
    assert.equal(at("/dashboard/collections/statements"), "payments");
    assert.equal(at("/dashboard/collections/electric-bill"), "utilities");
    assert.equal(at("/dashboard/workflows/w1"), "reminders");
    assert.equal(at("/dashboard/messages"), "settings");
  });
  test("Back shows inside a section, not on menu pages", () => {
    assert.equal(isMenuPage("/dashboard/operations/inbox", all), true);
    assert.equal(isMenuPage("/dashboard/tenants/t1", all), false);
  });
  test("switched-off features leave the menu", () => {
    const ids = (off: string[]) => visibleGroups(new Set(off)).flatMap((g) => g.items.map((i) => i.id));
    const noOps = ids(["operations"]);
    for (const id of ["moves", "repairs", "expenses", "messages", "reports"]) assert.ok(!noOps.includes(id), id);
    assert.ok(!visibleGroups(new Set(["operations", "channels", "automations", "workflows", "reminders"])).some((g) => g.id === "communicate"));
  });
  test("Reminders opens the first page still switched on", () => {
    const href = (off: string[]) => visibleGroups(new Set(off)).flatMap((g) => g.items).find((i) => i.id === "reminders")?.href;
    assert.equal(href([]), "/dashboard/automations");
    assert.equal(href(["automations"]), "/dashboard/workflows");
    assert.equal(href(["automations", "workflows"]), "/dashboard/reminders");
    assert.equal(href(["automations", "workflows", "reminders"]), undefined);
  });
});
