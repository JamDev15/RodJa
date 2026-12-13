// Advanced billing rules: which ones apply to a property. Every rule needs
// BOTH the account switch (Account.advancedBilling, set by the platform
// admin) and the property's own setting, so turning the account switch off
// returns every property to the standard behaviour without touching data.

import type { BillingProfile } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseWaterTiers, type ReminderConfig, type WaterTier } from "./advanced-rules";
import type { CycleConfig, ScheduleConfig } from "./calendar";
import { forbidden } from "./errors";

export async function accountHasAdvancedBilling(accountId: string): Promise<boolean> {
  try {
    const a = await prisma.account.findUnique({ where: { id: accountId }, select: { advancedBilling: true } });
    return a?.advancedBilling === true;
  } catch (err) {
    console.error("[advanced] could not read the account switch; treating it as off:", err);
    return false;
  }
}

export async function requireAdvancedBilling(accountId: string): Promise<void> {
  if (!(await accountHasAdvancedBilling(accountId))) throw forbidden("Advanced billing rules aren't turned on for this account");
}

export interface AdvancedRules extends ReminderConfig {
  on: boolean;
  assignedCycleBilling: boolean;
  autoReleaseDrafts: boolean;
  notifyDraftsAwaiting: boolean;
  waterTiers: WaterTier[] | null;
  requireMeterBaseline: boolean;
  autoAcceptPayments: boolean;
  commissionRateBps: number | null;
}

const OFF: AdvancedRules = {
  on: false,
  assignedCycleBilling: false,
  autoReleaseDrafts: false,
  notifyDraftsAwaiting: false,
  friendlyReminderDaysBefore: null,
  dueDateReminder: false,
  overdueReminderDaysAfter: null,
  waterTiers: null,
  requireMeterBaseline: false,
  autoAcceptPayments: false,
  commissionRateBps: null,
};

export function rulesFrom(profile: BillingProfile | null, accountOn: boolean): AdvancedRules {
  if (!profile || !accountOn) return OFF;
  return {
    on: true,
    assignedCycleBilling: profile.assignedCycleBilling,
    autoReleaseDrafts: profile.autoReleaseDrafts,
    notifyDraftsAwaiting: profile.notifyDraftsAwaiting,
    friendlyReminderDaysBefore: profile.friendlyReminderDaysBefore,
    dueDateReminder: profile.dueDateReminder,
    overdueReminderDaysAfter: profile.overdueReminderDaysAfter,
    waterTiers: parseWaterTiers(profile.waterTiers),
    requireMeterBaseline: profile.requireMeterBaseline,
    autoAcceptPayments: profile.autoAcceptPayments,
    commissionRateBps: profile.commissionRateBps,
  };
}

export async function rulesFor(profile: BillingProfile | null): Promise<AdvancedRules> {
  if (!profile) return OFF;
  return rulesFrom(profile, await accountHasAdvancedBilling(profile.accountId));
}

/** Schedule for one assigned cycle: the period runs to the day before the same cycle next month. */
export function singleCycleSchedule(cfg: ScheduleConfig, key: string): ScheduleConfig {
  return { ...cfg, cycles: cfg.cycles.filter((c: CycleConfig) => c.key === key) };
}

/** "15th" / "30th" group label for a cycle key. */
export function cycleGroupLabel(cycles: CycleConfig[], key: string | null | undefined): string {
  const c = cycles.find((x) => x.key === key);
  if (!c) return "No billing day";
  const v = c.day % 100;
  const suffix = ["th", "st", "nd", "rd"][(v - 20) % 10] || ["th", "st", "nd", "rd"][v] || "th";
  return `${c.day}${suffix} group`;
}
