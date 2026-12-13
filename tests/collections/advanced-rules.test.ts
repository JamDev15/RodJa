// Pure rules for the advanced billing set (no database).
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import {
  DEFAULT_WATER_TIERS,
  commissionOf,
  monthSegments,
  parseWaterTiers,
  prorateAllowance,
  prorateCalendarMonth,
  reminderDue,
  tierFor,
  waterTiersFromText,
  waterTiersToText,
} from "@/lib/collections/advanced-rules";
import { singleCycleSchedule } from "@/lib/collections/advanced";
import { cycleSchedule } from "@/lib/collections/calendar";
import { excessProposal } from "@/lib/collections/meters";
import { planCycleCharges, type RecurringChargeInput } from "@/lib/collections/plan";

const CFG = { cycles: [{ key: "A", day: 15 }, { key: "B", day: 30 }], shortMonthPolicy: "LAST_DAY" as const, generateDaysBefore: 10, distributeDaysBefore: 7, dueDaysAfter: 0 };

describe("assigned cycle schedule", () => {
  test("15th group: one monthly period, D-10 draft, D-7 release, due on the 15th", () => {
    const s = cycleSchedule(singleCycleSchedule(CFG, "A"), "2026-12-A")!;
    assert.equal(s.periodStart, "2026-12-15");
    assert.equal(s.periodEnd, "2027-01-14");
    assert.equal(s.generateOn, "2026-12-05");
    assert.equal(s.distributeOn, "2026-12-08");
    assert.equal(s.dueDate, "2026-12-15");
  });
  test("30th group: Feb 28 (ordinary) and Feb 29 (leap), back to the 30th in March", () => {
    assert.equal(cycleSchedule(singleCycleSchedule(CFG, "B"), "2027-02-B")!.cycleDate, "2027-02-28");
    assert.equal(cycleSchedule(singleCycleSchedule(CFG, "B"), "2028-02-B")!.cycleDate, "2028-02-29");
    const jan = cycleSchedule(singleCycleSchedule(CFG, "B"), "2027-01-B")!;
    assert.equal(jan.periodEnd, "2027-02-27");
    assert.equal(cycleSchedule(singleCycleSchedule(CFG, "B"), "2027-03-B")!.cycleDate, "2027-03-30");
  });
});

describe("calendar-month proration, whole pesos", () => {
  test("full period is not prorated", () => {
    const p = prorateCalendarMonth(570000, { start: "2026-12-15", end: "2027-01-14" }, { from: "2026-12-01", to: null });
    assert.equal(p.prorated, false);
    assert.equal(p.amountCentavos, 570000);
  });
  test("crossing months uses each month's own days and rounds down to the peso", () => {
    // Move in Dec 20: Dec 20–31 = 12/31, Jan 1–14 = 14/31 → 5700 × 26/31 = 4780.645… → ₱4,780
    const p = prorateCalendarMonth(570000, { start: "2026-12-15", end: "2027-01-14" }, { from: "2026-12-20", to: null });
    assert.equal(p.amountCentavos, 478000);
    assert.deepEqual(p.segments.map((s) => [s.month, s.days, s.daysInMonth]), [["2026-12", 12, 31], ["2027-01", 14, 31]]);
  });
  test("February uses 28 days", () => {
    // Move out Feb 20 in a Feb 1 – Feb 28 period: 5500 × 20/28 = 3928.57 → ₱3,928
    const p = prorateCalendarMonth(550000, { start: "2027-02-01", end: "2027-02-28" }, { from: "2026-01-01", to: "2027-02-20" });
    assert.equal(p.amountCentavos, 392800);
  });
  test("monthSegments splits by calendar month", () => {
    assert.deepEqual(monthSegments("2027-01-30", "2027-03-02").map((s) => s.days), [2, 28, 2]);
  });
  test("plan: rent and water base prorated, one monthly rent on the assigned cycle", () => {
    const s = cycleSchedule(singleCycleSchedule(CFG, "A"), "2026-12-A")!;
    const rent: RecurringChargeInput = { id: "r", type: "RENT", description: "Room rent", amountCentavos: 570000, amountBasis: "MONTHLY_SPLIT", frequency: "EVERY_CYCLE", intervalMonths: 1, cycleKey: null, startMonth: "2026-01", endMonth: null, isActive: true };
    const plan = planCycleCharges({
      cycle: s,
      monthlyCycleKey: "A",
      recurring: [rent],
      water: { waterEnabled: true, waterBaseCentavos: 35000, waterPerExtraCentavos: 20000, waterMaxOccupants: 4, waterTiers: DEFAULT_WATER_TIERS },
      occupantCount: 2,
      waterOverride: null,
      proration: { policy: "CALENDAR_MONTH_WHOLE_PESO", periodStart: s.periodStart, periodEnd: s.periodEnd, occupiedFrom: "2026-12-20", occupiedTo: null },
    });
    assert.equal(plan.charges.find((c) => c.type === "RENT")!.amountCentavos, 478000);
    // 550 × 26/31 = 461.29 → ₱461
    assert.equal(plan.charges.find((c) => c.type === "WATER")!.amountCentavos, 46100);
    assert.equal(plan.charges.filter((c) => c.type === "RENT").length, 1);
  });
});

describe("water tiers", () => {
  test("Byron's example: 2 occupants using 19 m³ = ₱550 + 2 × ₱35 = ₱620", () => {
    const tier = tierFor(DEFAULT_WATER_TIERS, 2)!;
    const ex = excessProposal(new Prisma.Decimal("19"), new Prisma.Decimal(tier.allowance), 3500)!;
    assert.equal(tier.baseCentavos + ex.proposedCentavos, 62000);
  });
  test("no tier for 4 occupants → no automatic charge", () => {
    assert.equal(tierFor(DEFAULT_WATER_TIERS, 4), null);
  });
  test("text round trip and validation", () => {
    const parsed = waterTiersFromText("1, 350, 10\n2, ₱550, 17\n3, 750, 24");
    assert.ok(!("error" in parsed));
    assert.deepEqual(parsed, DEFAULT_WATER_TIERS);
    assert.equal(waterTiersToText(DEFAULT_WATER_TIERS), "1, 350, 10\n2, 550, 17\n3, 750, 24");
    assert.ok("error" in (waterTiersFromText("1, 350, 10\n1, 400, 12") as object));
    assert.equal(parseWaterTiers([{ occupants: 1, baseCentavos: 1, allowance: "x" }]), null);
  });
  test("allowance prorates to 3 decimals", () => {
    assert.equal(prorateAllowance("10", { occupiedDays: 15, totalDays: 30 }), "5");
    assert.equal(prorateAllowance("17", { occupiedDays: 26, totalDays: 31 }), "14.258");
    assert.equal(prorateAllowance("10", { occupiedDays: 30, totalDays: 30 }), "10");
  });
});

describe("reminders D-3, D0, D+6", () => {
  const cfg = { friendlyReminderDaysBefore: 3, dueDateReminder: true, overdueReminderDaysAfter: 6 };
  test("each reminder on its own day, none during the grace period", () => {
    assert.equal(reminderDue(cfg, "2026-12-15", "2026-12-11"), null);
    assert.equal(reminderDue(cfg, "2026-12-15", "2026-12-12"), "FRIENDLY");
    assert.equal(reminderDue(cfg, "2026-12-15", "2026-12-15"), "DUE");
    for (const d of ["2026-12-16", "2026-12-18", "2026-12-20"]) assert.equal(reminderDue(cfg, "2026-12-15", d), null, d);
    assert.equal(reminderDue(cfg, "2026-12-15", "2026-12-21"), "OVERDUE");
  });
  test("a missed run catches up the next day, but never sends a stale reminder", () => {
    assert.equal(reminderDue(cfg, "2026-12-15", "2026-12-13"), "FRIENDLY");
    assert.equal(reminderDue(cfg, "2026-12-15", "2026-12-22"), "OVERDUE");
    assert.equal(reminderDue(cfg, "2026-12-15", "2026-12-25"), null);
  });
  test("no day-1 reminder and nothing repeats", () => {
    assert.equal(reminderDue(cfg, "2026-12-15", "2026-12-16"), null);
    assert.equal(reminderDue({ ...cfg, overdueReminderDaysAfter: null }, "2026-12-15", "2026-12-21"), null);
  });
});

describe("commission", () => {
  test("8% of ₱118,000 = ₱9,440", () => {
    assert.equal(commissionOf(11_800_000, 800), 944_000);
  });
});
