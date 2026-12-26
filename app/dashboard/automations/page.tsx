import { asBillType } from "@/lib/automation-meta";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isSmsConfiguredFor } from "@/lib/sms";
import { disabledFeatures } from "@/lib/features";
import { BillReminderSetup } from "./bill-reminder-setup";
import { AutomationsManager, type AutomationRow } from "./automations-manager";

export default async function AutomationsPage() {
  const session = await auth();
  const accountId = (session?.user as any)?.accountId as string;

  const automations = await prisma.automation.findMany({
    where: { accountId },
    include: { _count: { select: { runs: { where: { status: "sent" } } } } },
    orderBy: { createdAt: "asc" },
  });

  const tenants = (
    await prisma.tenant.findMany({
      where: { isActive: true, deletedAt: null, unit: { property: { accountId } } },
      select: { id: true, name: true, unit: { select: { unitNumber: true, property: { select: { name: true } } } } },
      orderBy: [{ unit: { property: { name: "asc" } } }, { name: "asc" }],
    })
  ).map((t) => ({ id: t.id, name: t.name, unit: t.unit.unitNumber, property: t.unit.property.name }));

  const cfg = await prisma.reminderConfig.findUnique({ where: { accountId }, select: { enabled: true, billRemindersEnabled: true } });
  const off = await disabledFeatures(accountId);
  const builtInOn = !off.has("reminders") && (!cfg || cfg.enabled || cfg.billRemindersEnabled);
  const overlap = builtInOn && automations.some((a) => a.isActive && a.audience !== "owner" && ["before_due", "on_due", "after_due", "every_after_due"].includes(a.trigger));

  const rows: AutomationRow[] = automations.map((a) => ({
    id: a.id,
    name: a.name,
    isActive: a.isActive,
    trigger: a.trigger,
    offsetDays: a.offsetDays,
    audience: a.audience,
    channels: Array.isArray(a.channels) ? (a.channels as string[]) : [],
    subject: a.subject,
    message: a.message,
    onlyUnpaid: a.onlyUnpaid,
    tenantIds: Array.isArray(a.tenantIds) ? (a.tenantIds as string[]) : null,
    billType: asBillType(a.billType),
    lastRunAt: a.lastRunAt?.toISOString() ?? null,
    sentCount: a._count.runs,
  }));

  const smsConfigured = await isSmsConfiguredFor(accountId);

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-th-ink">Custom reminders</h1>
        <p className="text-th-muted text-sm mt-1">
          Build your own reminder rules for tenants and yourself — by email, SMS, tenant portal, or push.
          Everything sent is recorded in{" "}
          <Link href="/dashboard/messages" className="text-th-accent hover:text-th-accent">Message History</Link>.
          For multi-step sequences (wait, follow up, stop when paid), use{" "}
          <Link href="/dashboard/workflows" className="text-th-accent hover:text-th-accent">Follow-up sequences</Link>.
        </p>
      </div>
      {overlap && (
        <div className="rounded-lg border border-th-due/30 bg-th-due-soft p-3 text-sm text-th-ink" role="status">
          Built-in and custom bill reminders are both active. Tenants may receive overlapping reminders. Review{" "}
          <Link href="/dashboard/reminders" className="font-medium underline">Built-in schedules</Link> before enabling more rules.
        </div>
      )}
      <BillReminderSetup smsConfigured={smsConfigured} builtInOn={builtInOn} />
      <AutomationsManager automations={rows} smsConfigured={smsConfigured} tenants={tenants} />
    </div>
  );
}

