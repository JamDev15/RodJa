import { test } from "node:test";
import assert from "node:assert/strict";
import { matchAutomation, previousUnpaid, amountDueFor, varsFor, type TenantFull } from "../lib/automations";

// Due on the 2nd. Nov electric (2,500) never paid; Dec rent billed.
const led = (month: string, extra: Record<string, unknown>) => ({
  id: month, tenantId: "t", month, rentAmount: 3000, rentPaidAmount: null, rentPaid: false,
  electricAmount: null, electricPaidAmount: null, electricPaid: false, waterAmount: null, waterPaidAmount: null, waterPaid: false,
  otherAmount: null, otherPaidAmount: null, otherLabel: null, otherPaid: false, balance: 0, balancePaid: false, notes: null,
  createdAt: new Date(), updatedAt: new Date(), ...extra,
});
const tenant = {
  id: "t", name: "Jamilah Duarte", dueDay: 2, moveOutDate: null,
  unit: { rentAmount: 3000, unitNumber: "1", property: { name: "Rodja" } },
  ledger: [led("2026-11", { rentPaid: true, electricAmount: 2500 }), led("2026-12", {})],
  payments: [], contracts: [],
} as unknown as TenantFull;
const every3 = { trigger: "every_after_due", offsetDays: 3 };
const at = (d: string) => new Date(`${d}T09:00:00+08:00`);

test("repeats every 3 days after the due date", () => {
  assert.equal(matchAutomation(every3, tenant, at("2026-12-02")), null); // due day itself: the on-due reminder's job
  assert.equal(matchAutomation(every3, tenant, at("2026-12-05"))?.periodKey, "due:2026-12:+3");
  assert.equal(matchAutomation(every3, tenant, at("2026-12-06")), null);
  assert.equal(matchAutomation(every3, tenant, at("2026-12-08"))?.periodKey, "due:2026-12:+6");
  assert.equal(matchAutomation(every3, tenant, at("2026-12-11"))?.periodKey, "due:2026-12:+9");
});

test("before next month's due date it keeps counting from last month's", () => {
  // Jan 1: Jan 2 not yet due, so Dec 2 + 30 days
  assert.equal(matchAutomation(every3, tenant, at("2027-01-01"))?.periodKey, "due:2026-12:+30");
});

test("unpaid bills from earlier months ride along", () => {
  const prev = previousUnpaid(tenant, "2026-12", "all");
  assert.equal(prev.total, 2500);
  assert.equal(prev.items[0].label, "electric bill");
  assert.equal(previousUnpaid(tenant, "2026-12", "water").total, 0);
  assert.equal(amountDueFor(tenant, "2026-12", "rent"), 3000);
  const vars = varsFor({ ownerName: "O", name: "B", gcashNumber: null, mayaNumber: null } as never, tenant, { offsetDays: 3, billType: "all" }, { periodKey: "x", monthKey: "2026-12", dueDate: null, leaseEnd: null });
  assert.equal(vars.previous_unpaid, "₱2,500");
  assert.equal(vars.total_due, "₱5,500");
  assert.match(vars.previous_unpaid_line, /Still unpaid from before: November 2026 electric bill ₱2,500\. Total to pay now: ₱5,500\./);
});

test("nothing from before: empty line", () => {
  const paid = { ...tenant, ledger: [led("2026-12", {})] } as unknown as TenantFull;
  const vars = varsFor({ ownerName: "O", name: "B", gcashNumber: null, mayaNumber: null } as never, paid, { offsetDays: 3, billType: "rent" }, { periodKey: "x", monthKey: "2026-12", dueDate: null, leaseEnd: null });
  assert.equal(vars.previous_unpaid_line, "");
});

test("only old bills unpaid: amount_due is the old amount, not ₱0", () => {
  const vars = varsFor({ ownerName: "O", name: "B", gcashNumber: null, mayaNumber: null } as never, tenant, { offsetDays: 3, billType: "electric" }, { periodKey: "x", monthKey: "2026-12", dueDate: null, leaseEnd: null });
  assert.equal(vars.amount_due, "₱2,500");
  assert.equal(vars.total_due, "₱2,500");
});
