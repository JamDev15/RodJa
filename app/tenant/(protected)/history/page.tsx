import { auth } from "@/lib/auth";
import { formatCurrency } from "@/lib/utils";
import { PaymentHistoryList, paymentTotals } from "@/components/tenant/payment-history";

export default async function TenantHistoryPage() {
  const session = await auth();
  const tenantId = (session?.user as { tenantId?: string } | undefined)?.tenantId;
  if (!tenantId) return null;
  const totals = await paymentTotals(tenantId);
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-th-ink">History</h1>
        <p className="text-sm text-th-muted">Every payment you&apos;ve sent, with receipts.</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-th-line bg-th-surface p-4">
          <p className="text-xs text-th-faint">Paid in {totals.year}</p>
          <p className="text-xl font-bold text-th-ink">{formatCurrency(totals.thisYear)}</p>
        </div>
        <div className="rounded-xl border border-th-line bg-th-surface p-4">
          <p className="text-xs text-th-faint">Paid all time</p>
          <p className="text-xl font-bold text-th-ink">{formatCurrency(totals.allTime)}</p>
          <p className="text-xs text-th-faint">{totals.count} payment{totals.count === 1 ? "" : "s"}</p>
        </div>
      </div>
      <PaymentHistoryList tenantId={tenantId} />
    </div>
  );
}
