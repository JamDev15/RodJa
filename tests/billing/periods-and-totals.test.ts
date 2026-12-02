// Rent periods on receipts, and paid/pending totals from both the Payments
// page and the Monthly Bill Tracker. No database needed.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { rentPeriod } from "@/lib/rent-period";
import { paidByTenantMonth, tenantTotals, ledgerRentSettled } from "@/lib/money-summary";
import type { MonthlyLedger } from "@prisma/client";

const manila = (s: string) => new Date(`${s}T00:00:00+08:00`);

describe("rent period from the move-in day", () => {
  const movedIn = manila("2026-11-02");
  test("paid after use: the Dec 2 payment covers Nov 2 – Dec 1", () => {
    assert.equal(rentPeriod(movedIn, "2026-12", true)?.label, "Nov 2 – Dec 1, 2026");
  });
  test("paid in advance: the Dec 2 payment covers Dec 2 – Jan 1", () => {
    assert.equal(rentPeriod(movedIn, "2026-12", false)?.label, "Dec 2, 2026 – Jan 1, 2027");
  });
  test("a month-end move-in day is clamped to short months", () => {
    assert.equal(rentPeriod(manila("2026-01-31"), "2026-02", false)?.label, "Feb 28 – Mar 30, 2026");
  });
  test("the first period never starts before move-in", () => {
    assert.equal(rentPeriod(manila("2026-11-20"), "2026-11", false)?.label, "Nov 20 – Dec 19, 2026");
  });
  test("bad month gives no period", () => {
    assert.equal(rentPeriod(movedIn, "December", false), null);
  });
});

const ledger = (o: Partial<MonthlyLedger>): MonthlyLedger => ({
  id: "l", tenantId: "t1", month: "2026-12", rentAmount: 3000, rentPaidAmount: null, rentPaid: false,
  electricAmount: null, electricPaidAmount: null, electricPaid: false, waterAmount: null, waterPaidAmount: null, waterPaid: false,
  otherAmount: null, otherPaidAmount: null, otherLabel: null, otherPaid: false, balance: 0, balancePaid: false, notes: null,
  createdAt: new Date(), updatedAt: new Date(), ...o,
});

describe("paid and pending totals", () => {
  test("rent marked paid in the tracker counts as collected", () => {
    const m = paidByTenantMonth([], [ledger({ rentPaid: true, electricAmount: 500, electricPaid: true })]);
    assert.equal(m.get("t1|2026-12"), 3500);
    assert.equal(ledgerRentSettled(ledger({ rentPaid: true })), true);
    assert.equal(ledgerRentSettled(ledger({})), false);
  });
  test("the same payment recorded in both places isn't counted twice", () => {
    const pays = [{ tenantId: "t1", month: "2026-12", status: "approved", amount: 3000 }];
    assert.equal(tenantTotals(pays, [ledger({ rentPaid: true })]).paid, 3000);
  });
  test("tenant totals add tracker months and approved payments", () => {
    const pays = [
      { tenantId: "t1", month: "2026-10", status: "approved", amount: 3000 },
      { tenantId: "t1", month: "2026-12", status: "submitted", amount: 3000 },
    ];
    const ledgers = [ledger({ month: "2026-11", rentPaid: true }), ledger({ month: "2026-12" }), ledger({ month: "2027-01" })];
    assert.deepEqual(tenantTotals(pays, ledgers, "2026-12"), { paid: 6000, pending: 3000 });
  });
});
