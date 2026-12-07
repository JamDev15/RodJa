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
