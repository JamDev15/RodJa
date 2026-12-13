// Pure rules for the advanced billing set (accounts with
// Account.advancedBilling). No database access here, so every rule is unit
// tested in tests/collections/advanced-rules.test.ts.

import { addDays, daysInMonth, monthOf, type DateOnly } from "./calendar";
import type { Centavos } from "./money";

export const DEFAULT_WATER_TIERS: WaterTier[] = [
  { occupants: 1, baseCentavos: 35000, allowance: "10" },
  { occupants: 2, baseCentavos: 55000, allowance: "17" },
  { occupants: 3, baseCentavos: 75000, allowance: "24" },
];

export interface WaterTier {
  occupants: number;
  baseCentavos: Centavos;
  /** Included consumption, decimal text with up to 3 places (e.g. "10"). */
  allowance: string;
}

/** The recommended setup applied by "Use the recommended rules". */
export const RECOMMENDED_ADVANCED_SETTINGS = {
  assignedCycleBilling: true,
  cycles: [
    { key: "A", day: 15 },
    { key: "B", day: 30 },
  ],
  shortMonthPolicy: "LAST_DAY",
  generateDaysBefore: 10,
  distributeDaysBefore: 7,
  dueDaysAfter: 0,
  autoGenerate: true,
  requireReview: true,
  autoReleaseDrafts: true,
  notifyDraftsAwaiting: true,
  friendlyReminderDaysBefore: 3,
  dueDateReminder: true,
  overdueReminderDaysAfter: 6,
  penaltyEnabled: false,
  prorationPolicy: "CALENDAR_MONTH_WHOLE_PESO",
  waterEnabled: true,
  waterTiers: DEFAULT_WATER_TIERS,
  meterExcessRateCentavos: 3500,
  requireMeterBaseline: true,
  autoAcceptPayments: true,
  commissionRateBps: 800,
  pettyCashFundCentavos: 1_000_000,
  pettyCashLowCentavos: 200_000,
} as const;

export function parseWaterTiers(raw: unknown): WaterTier[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const tiers: WaterTier[] = [];
  for (const t of raw) {
    const o = t as Partial<WaterTier>;
    if (!Number.isInteger(o.occupants) || (o.occupants as number) < 1) return null;
    if (!Number.isInteger(o.baseCentavos) || (o.baseCentavos as number) < 0) return null;
    if (typeof o.allowance !== "string" || !/^\d{1,9}(\.\d{1,3})?$/.test(o.allowance)) return null;
    tiers.push({ occupants: o.occupants as number, baseCentavos: o.baseCentavos as number, allowance: o.allowance });
  }
  if (new Set(tiers.map((t) => t.occupants)).size !== tiers.length) return null;
  return tiers.sort((a, b) => a.occupants - b.occupants);
}

/** Tiers from the settings text, one per line: "1, 350, 10". */
export function waterTiersFromText(text: string): WaterTier[] | { error: string } {
  const tiers: WaterTier[] = [];
  for (const raw of text.split(/\n/).map((l) => l.trim()).filter(Boolean)) {
    const parts = raw.split(/[,;\t]+/).map((p) => p.trim().replace(/^₱/, ""));
    if (parts.length !== 3) return { error: `"${raw}": write occupants, monthly charge, included m³` };
    const occupants = Number(parts[0]);
    const pesos = parts[1].replace(/,/g, "");
    if (!Number.isInteger(occupants) || occupants < 1 || occupants > 10) return { error: `"${raw}": occupants must be 1–10` };
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(pesos)) return { error: `"${raw}": monthly charge must be pesos, e.g. 350` };
    if (!/^\d{1,9}(\.\d{1,3})?$/.test(parts[2])) return { error: `"${raw}": included usage must be a number, e.g. 10` };
    const [w, f = ""] = pesos.split(".");
    tiers.push({ occupants, baseCentavos: Number(w) * 100 + Number(f.padEnd(2, "0")), allowance: parts[2] });
  }
  const parsed = parseWaterTiers(tiers);
  return parsed ?? { error: "Each number of occupants can appear only once" };
}

export function waterTiersToText(tiers: WaterTier[] | null): string {
  return (tiers ?? []).map((t) => `${t.occupants}, ${t.baseCentavos / 100}, ${t.allowance}`).join("\n");
}

export function tierFor(tiers: WaterTier[], occupants: number | null | undefined): WaterTier | null {
  if (occupants == null) return null;
  return tiers.find((t) => t.occupants === occupants) ?? null;
}

function dayNum(d: DateOnly): number {
  const [y, m, day] = d.split("-").map(Number);
  return Date.UTC(y, m - 1, day) / 86_400_000;
}

export interface MonthSegment {
  month: string;
  days: number;
  daysInMonth: number;
}

/** Days of [from, to] (inclusive) falling in each calendar month. */
export function monthSegments(from: DateOnly, to: DateOnly): MonthSegment[] {
  const out: MonthSegment[] = [];
  let cursor = from;
  while (cursor <= to) {
    const month = monthOf(cursor);
    const dim = daysInMonth(month);
    const monthEnd = `${month}-${String(dim).padStart(2, "0")}`;
    const end = monthEnd < to ? monthEnd : to;
    out.push({ month, days: dayNum(end) - dayNum(cursor) + 1, daysInMonth: dim });
    cursor = addDays(end, 1);
  }
  return out;
}

export interface CalendarProration {
  prorated: boolean;
  amountCentavos: Centavos;
  fullCentavos: Centavos;
  segments: MonthSegment[];
  occupiedFrom: DateOnly | null;
  occupiedTo: DateOnly | null;
}

/**
 * Monthly amount ÷ actual days in each calendar month × days occupied in that
 * month, summed, then rounded DOWN to the whole peso. A full period is never
 * prorated. Exact integer arithmetic (no floating point).
 */
export function prorateCalendarMonth(
  monthlyCentavos: Centavos,
  period: { start: DateOnly; end: DateOnly },
  occupied: { from: DateOnly; to: DateOnly | null },
): CalendarProration {
  const from = occupied.from > period.start ? occupied.from : period.start;
  const to = occupied.to && occupied.to < period.end ? occupied.to : period.end;
  const full = { prorated: false, amountCentavos: monthlyCentavos, fullCentavos: monthlyCentavos, segments: [], occupiedFrom: from, occupiedTo: to };
  if (from === period.start && to === period.end) return full;
  if (from > to) return { ...full, prorated: true, amountCentavos: 0, occupiedFrom: null, occupiedTo: null };
  const segments = monthSegments(from, to);
  let num = BigInt(0);
  let den = BigInt(1);
  for (const s of segments) {
    const dim = BigInt(s.daysInMonth);
    num = num * dim + BigInt(monthlyCentavos) * BigInt(s.days) * den;
    den = den * dim;
  }
  const pesos = num / (den * BigInt(100)); // floor
  const amount = Number(pesos) * 100;
  return { prorated: true, amountCentavos: Math.min(amount, monthlyCentavos), fullCentavos: monthlyCentavos, segments, occupiedFrom: from, occupiedTo: to };
}

/** Allowance scaled by the same occupied fraction, to 3 decimals (half up). */
export function prorateAllowance(allowance: string, fraction: { occupiedDays: number; totalDays: number }): string {
  if (fraction.occupiedDays >= fraction.totalDays) return allowance;
  const [w, f = ""] = allowance.split(".");
  const thousandths = BigInt(w) * BigInt(1000) + BigInt(f.padEnd(3, "0"));
  const scaled = (thousandths * BigInt(fraction.occupiedDays) * BigInt(2) + BigInt(fraction.totalDays)) / (BigInt(fraction.totalDays) * BigInt(2));
  const s = scaled.toString().padStart(4, "0");
  return `${s.slice(0, -3)}.${s.slice(-3)}`.replace(/\.?0+$/, "") || "0";
}

export type ReminderKind = "FRIENDLY" | "DUE" | "OVERDUE";

export interface ReminderConfig {
  friendlyReminderDaysBefore: number | null;
  dueDateReminder: boolean;
  overdueReminderDaysAfter: number | null;
}

/**
 * Which reminder (if any) belongs to `today` for a statement due on
 * `dueDate`. A missed daily run still sends a friendly or overdue reminder a
 * day or two late (never "due today" late), and never once the next one's
 * day has come. Sending at most once per statement is enforced by the log.
 */
export function reminderDue(cfg: ReminderConfig, dueDate: DateOnly, today: DateOnly): ReminderKind | null {
  const steps: { kind: ReminderKind; on: DateOnly }[] = [];
  if (cfg.friendlyReminderDaysBefore != null && cfg.friendlyReminderDaysBefore > 0) steps.push({ kind: "FRIENDLY", on: addDays(dueDate, -cfg.friendlyReminderDaysBefore) });
  if (cfg.dueDateReminder) steps.push({ kind: "DUE", on: dueDate });
  if (cfg.overdueReminderDaysAfter != null && cfg.overdueReminderDaysAfter > 0) steps.push({ kind: "OVERDUE", on: addDays(dueDate, cfg.overdueReminderDaysAfter) });
  steps.sort((a, b) => (a.on < b.on ? -1 : 1));
  for (let i = steps.length - 1; i >= 0; i--) {
    if (today < steps[i].on) continue;
    // "Due today" only on the day itself; the others may catch up a missed
    // run for a couple of days, but never once the next reminder's day comes.
    const own = addDays(steps[i].on, steps[i].kind === "DUE" ? 1 : 3);
    const next = i + 1 < steps.length ? steps[i + 1].on : own;
    const limit = next < own ? next : own;
    return today < limit ? steps[i].kind : null;
  }
  return null;
}

/** Commission on qualifying collections, rounded half up to the centavo. */
export function commissionOf(qualifyingCentavos: Centavos, rateBps: number): Centavos {
  return Math.floor((qualifyingCentavos * rateBps + 5000) / 10000);
}

/** Charge types whose collections earn commission. */
export const COMMISSION_CHARGE_TYPES = new Set(["RENT", "WATER", "WATER_EXCESS", "INTERNET", "PARKING"]);

/** Previous reading older than this many days means a monthly reading was missed. */
export const MISSED_READING_GAP_DAYS = 45;

export function daysBetween(a: DateOnly, b: DateOnly): number {
  return dayNum(b) - dayNum(a);
}
