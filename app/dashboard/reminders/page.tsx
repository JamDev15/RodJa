import Link from "next/link";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ReminderConfig } from "./reminder-config";
import { BuiltInSwitches } from "./built-in-switches";
import { PushSubscribeToggle } from "@/components/dashboard/push-subscribe-toggle";
import { ActionForm } from "@/components/collections/action-form";

export default async function RemindersPage() {
  const session = await auth();
  const user = session?.user as { accountId?: string; role?: string } | undefined;
  const accountId = user?.accountId as string;

  const [config, profiles] = await Promise.all([
    prisma.reminderConfig.findUnique({ where: { accountId } }),
    prisma.billingProfile.findMany({
      where: { property: { accountId } },
      select: { propertyId: true, enabled: true, vecoEnabled: true, vecoRemindersEnabled: true, vecoReceiptDueDay: true, distributeDaysBefore: true, electricProvider: true, property: { select: { name: true } } },
      orderBy: { property: { name: "asc" } },
    }),
  ]);
  const used = profiles.filter((p) => p.enabled || p.vecoEnabled);

  return (
    <div className="space-y-8 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-th-ink">Built-in schedules</h1>
        <p className="mt-1 text-sm text-th-muted">
          Ready-made reminders that come with TenantHub. For your own schedule (e.g. rent 3 days before and on the due date), use{" "}
          <Link href="/dashboard/automations" className="text-th-accent hover:underline">Custom reminders › Bill reminders</Link>; then turn these off so tenants
          don&apos;t get two reminders.
        </p>
      </div>

      <BuiltInSwitches enabled={config?.enabled ?? true} billRemindersEnabled={config?.billRemindersEnabled ?? true} />

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-th-ink">Rent due reminders: days and channels</h2>
        <ReminderConfig config={config} accountId={accountId} />
      </section>

      {used.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold text-th-ink">Statements and electricity receipts</h2>
            <p className="text-sm text-th-muted">For properties using Collections (statements) or tracking tenants&apos; own electricity receipts.</p>
          </div>
          {used.map((p) => (
            <div key={p.propertyId} className="rounded-xl border border-th-line bg-th-surface p-4">
              <p className="mb-3 font-medium text-th-ink">{p.property.name}</p>
              <ActionForm
                url="/api/collections/profile"
                body={{ propertyId: p.propertyId }}
                submitLabel="Save"
                size="default"
                successMessage="Saved"
                fields={[
                  ...(p.enabled ? [{ name: "distributeDaysBefore", label: "Email issued statements this many days before the cycle date", type: "number" as const, defaultValue: String(p.distributeDaysBefore), hint: "0 = on the cycle date." }] : []),
                  ...(p.vecoEnabled ? [
                    { name: "vecoRemindersEnabled", label: `Remind tenants who haven't uploaded their ${p.electricProvider} receipt`, type: "checkbox" as const, defaultValue: p.vecoRemindersEnabled },
                    { name: "vecoReceiptDueDay", label: `A month's ${p.electricProvider} receipt is due by this day of the next month`, type: "number" as const, defaultValue: String(p.vecoReceiptDueDay) },
                  ] : []),
                ]}
              />
            </div>
          ))}
        </section>
      )}

      {user?.role === "LANDLORD" && <PushSubscribeToggle />}
    </div>
  );
}

