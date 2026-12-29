import { test } from "node:test";
import assert from "node:assert/strict";
import { APPS, CHECKED_ON, COMPARE_ROWS } from "@/lib/compare";
import { PLANS, peso } from "@/lib/pricing";

test("the comparison is complete and shows our current prices", () => {
  assert.match(CHECKED_ON, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(new Set(APPS.map((a) => a.name)).size, APPS.length);
  assert.equal(APPS.filter((a) => a.ours).length, 1);
  for (const a of APPS) {
    if (!a.ours) assert.match(a.url, /^https:\/\//);
    for (const r of COMPARE_ROWS) assert.ok(a[r.key].trim(), `${a.name}: ${r.label} is empty`);
  }
  for (const p of PLANS) assert.ok(APPS[0].price.includes(peso(p.price)));
});
