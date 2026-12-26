import { test } from "node:test";
import assert from "node:assert/strict";
import { matchesTenant, searchWords } from "../lib/tenant-search";

const jamilah = { name: "Jamilah Marram Q Duarte", phone: "09359539832", unitNumber: "1", propertyName: "Rodja" };
const room10 = { name: "Juan Cruz", phone: "09170000000", unitNumber: "10", propertyName: "Rodja" };
const m = (q: string, t: typeof jamilah) => matchesTenant(searchWords(q), t);

test("room number search is exact", () => {
  assert.equal(m("room 1", jamilah), true);
  assert.equal(m("Room1", jamilah), true);
  assert.equal(m("1", jamilah), true);
  assert.equal(m("room 1", room10), false);
  assert.equal(m("unit 10", room10), true);
});

test("name, property and phone", () => {
  assert.equal(m("jamilah", jamilah), true);
  assert.equal(m("duarte", jamilah), true);
  assert.equal(m("rodja 1", jamilah), true);
  assert.equal(m("rodja 1", room10), false);
  assert.equal(m("9539832", jamilah), true);
  assert.equal(m("maria", jamilah), false);
  assert.equal(m("", jamilah), true);
});


import { collectionFilters, collectionsHref, matchingCollectionTenants } from "../lib/collection-filters";

test("collection tabs preserve search and property filters", () => {
  assert.equal(collectionsHref("late", "Room 1", "p&1"), "/dashboard/unpaid?status=late&q=Room+1&propertyId=p%261");
  assert.equal(collectionsHref("all", "", ""), "/dashboard/unpaid");
  assert.deepEqual(collectionFilters({ q: ["invalid"], status: "other", propertyId: ["invalid"] }), { q: "", view: "all", propertyId: "" });
});
test("collection filters combine property and exact room search", () => {
  const tenants = [
    { id: "a", name: "Alex", phone: "09123456789", unit: { unitNumber: "1", property: { id: "p1", name: "North" } } },
    { id: "b", name: "Alex", unit: { unitNumber: "10", property: { id: "p1", name: "North" } } },
    { id: "c", name: "Sam", unit: { unitNumber: "1", property: { id: "p2", name: "South" } } },
  ];
  assert.deepEqual([...matchingCollectionTenants(tenants, "room 1", "p1")], ["a"]);
  assert.deepEqual([...matchingCollectionTenants(tenants, "room 1", "")], ["a", "c"]);
  assert.deepEqual([...matchingCollectionTenants(tenants, "4567", "p1")], ["a"]);
  assert.deepEqual([...matchingCollectionTenants(tenants, "", "unknown")], []);
});
