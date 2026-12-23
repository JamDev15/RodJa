import { redirect } from "next/navigation";
import { currentActor } from "@/lib/collections/actor";
import { prisma } from "@/lib/prisma";
import { isSmsConfigured, defaultSenderName } from "@/lib/sms";
import { BackLink } from "@/components/back-link";
import { SmsGatewayForm } from "./sms-gateway-form";

export default async function SmsSettingsPage() {
  const actor = await currentActor();
  if (!actor || actor.kind !== "ADMIN") redirect("/login");
  const [row, account] = await Promise.all([
    prisma.smsGateway.findUnique({ where: { accountId: actor.accountId } }),
    prisma.account.findUnique({ where: { id: actor.accountId }, select: { phone: true } }),
  ]);

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <BackLink href="/dashboard/settings" />
        <div>
          <h1 className="text-2xl font-bold text-th-ink">SMS</h1>
          <p className="text-sm text-th-muted">
            Connect your own Semaphore account so reminders and automation texts to your tenants go out from your account, using your own credits and sender name.
          </p>
        </div>
      </div>
      <SmsGatewayForm
        canEdit={actor.role === "LANDLORD"}
        initial={row ? { last4: row.apiKeyLast4, senderName: row.senderName, lastTestAt: row.lastTestAt?.toISOString() ?? null, lastTestOk: row.lastTestOk, lastTestNote: row.lastTestNote } : null}
        ownerPhone={account?.phone ?? ""}
        platformAvailable={isSmsConfigured()}
        platformSender={defaultSenderName()}
      />
    </div>
  );
}
