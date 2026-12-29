import { NextResponse } from "next/server";
import { runReminderSweep } from "@/lib/reminders";
import { runBillingSweep, runFreeTrialSweep } from "@/lib/billing";
import { runBillReminderSweep } from "@/lib/bill-reminders";
import { runMonthlyReportSweep } from "@/lib/monthly-report";
import { runAutomationSweep } from "@/lib/automations";
import { runWorkflowSweep } from "@/lib/workflows";
import { runOwnerWorkflowSweep } from "@/lib/owner-workflows";
import { runCollectionsSweep } from "@/lib/collections/sweep";
import { sendLeaseExpiryNotices } from "@/lib/operations/summary";
import { shrinkOldPhotos } from "@/lib/collections/files";
import { runDueSchedules, sendDueNotifications } from "@/lib/channels";

export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization");
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Sequential, not parallel — the Supabase pooler here has a low
  // concurrent-connection cap, and all sweeps touch the DB heavily. Each one
  // is isolated so a failure in one doesn't skip the rest.
  const run = async <T,>(name: string, fn: () => Promise<T>) => {
    try {
      return await fn();
    } catch (err) {
      console.error(`Cron sweep "${name}" failed:`, err);
      return { error: String(err) };
    }
  };

  const reminders = await run("reminders", () => runReminderSweep());
  const billReminders = await run("billReminders", () => runBillReminderSweep());
  const automations = await run("automations", () => runAutomationSweep());
  const ownerWorkflows = await run("ownerWorkflows", () => runOwnerWorkflowSweep());
  const billing = await run("billing", () => runBillingSweep());
  const freeTrials = await run("freeTrials", () => runFreeTrialSweep());
  const workflows = await run("workflows", () => runWorkflowSweep());
  const monthlyReports = await run("monthlyReports", () => runMonthlyReportSweep());
  // Statement drafts/distribution and VECO reminders for properties that
  // have collections billing turned on (no-op for everyone else).
  const collections = await run("collections", () => runCollectionsSweep());
  // Owner email 30 days before a recorded lease term ends (Phase 2 lease terms only).
  const leaseExpiry = await run("leaseExpiry", () => sendLeaseExpiryNotices());
  const channelUpdates = await run("channelUpdates", async () => ({ posted: await runDueSchedules(), emailed: await sendDueNotifications() }));
  const oldPhotos = await run("oldPhotos", () => shrinkOldPhotos());
  return NextResponse.json({ reminders, billReminders, automations, ownerWorkflows, billing, freeTrials, workflows, monthlyReports, collections, leaseExpiry, channelUpdates, oldPhotos });
}
