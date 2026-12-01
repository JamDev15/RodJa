import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { currentActor } from "@/lib/collections/actor";
import { prisma } from "@/lib/prisma";
import { PH_BANKS, paymentMethodsFor } from "@/lib/payment-methods";
import { PaymentMethodsManager } from "@/components/payments/payment-methods-manager";

export default async function PaymentMethodsPage() {
  const actor = await currentActor();
  if (!actor || actor.kind !== "ADMIN") redirect("/login");
  const [methods, account] = await Promise.all([
    paymentMethodsFor(actor.accountId, { includeInactive: true }),
    prisma.account.findUnique({ where: { id: actor.accountId }, select: { ownerName: true, gcashNumber: true, mayaNumber: true, bankDetails: true } }),
  ]);
  const hasOld = methods.length === 0 && !!(account?.gcashNumber || account?.mayaNumber || account?.bankDetails);

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/dashboard/settings" className="text-th-muted hover:text-th-ink" aria-label="Back to settings"><ArrowLeft className="h-5 w-5" /></Link>
        <div>
          <h1 className="text-2xl font-bold text-th-ink">Payment methods</h1>
          <p className="text-sm text-th-muted">How tenants pay you. They see these, with your QR codes, on their Pay and Bills pages, and the numbers appear in bill emails.</p>
        </div>
      </div>
      {hasOld && (
        <p className="rounded-xl border border-th-due/30 bg-th-due-soft p-3 text-sm text-th-ink">
          Tenants currently see your old details ({[account?.gcashNumber && `GCash ${account.gcashNumber}`, account?.mayaNumber && `Maya ${account.mayaNumber}`, account?.bankDetails].filter(Boolean).join(" · ")}).
          Add them here with their QR codes; once you add one, this list replaces the old details.
        </p>
      )}
      <PaymentMethodsManager methods={methods} banks={PH_BANKS} ownerName={account?.ownerName ?? ""} />
    </div>
  );
}
