// Analytics totals per month and the download tabs. No database needed.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { analyticsSheets, monthsBetween, sumOf, totalsByMonth, type Entry } from "@/lib/analytics";

const e = (month: string, o: Partial<Entry>): Entry => ({
  at: new Date(`${month}-10T02:00:00Z`), month, tenantId: "t", rent: 0, electric: 0, water: 0, other: 0, total: 0,
  source: "tracker", method: "Marked paid", tenantName: "Ana", unit: "1", property: "Jam", ...o,
});

describe("analytics", () => {
  const entries = [
    e("2026-11", { rent: 3000, electric: 400, total: 3400 }),
    e("2026-11", { rent: 5000, total: 5000, source: "payment", method: "gcash" }),
    e("2026-12", { water: 200, total: 200 }),
  ];
  const months = totalsByMonth(entries, monthsBetween("2026-10", "2026-12"));

  test("every month in the range is listed, with totals per bill type", () => {
    assert.deepEqual(months.map((m) => [m.month, m.rent, m.electric, m.water, m.total, m.count]), [
      ["2026-10", 0, 0, 0, 0, 0],
      ["2026-11", 8000, 400, 0, 8400, 2],
      ["2026-12", 0, 0, 200, 200, 1],
    ]);
    assert.equal(sumOf(months, "rent"), 8000);
    assert.equal(sumOf(months, "total"), 8600);
    assert.deepEqual(monthsBetween("2026-11", "2027-02"), ["2026-11", "2026-12", "2027-01", "2027-02"]);
  });

  test("a Rent download has only rent, newest month first, and only rent payments", () => {
    const [byMonth, payments] = analyticsSheets(entries, months, "rent");
    assert.deepEqual(byMonth.columns.map((c) => c.key), ["month", "rent"]);
    assert.deepEqual(byMonth.rows.map((r) => [r.month, r.rent]), [["December 2026", 0], ["November 2026", 8000], ["October 2026", 0]]);
    assert.equal(payments.rows.length, 2, "the water-only payment is left out");
    assert.deepEqual(payments.rows.map((r) => r.how), ["Marked paid", "gcash"]);
  });

  test("an all-bills download has every type and a total column", () => {
    const [byMonth, payments] = analyticsSheets(entries, months, null);
    assert.deepEqual(byMonth.columns.map((c) => c.key), ["month", "rent", "electric", "water", "other", "total"]);
    assert.equal(payments.rows.length, 3);
  });
});
