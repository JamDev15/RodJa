import { prisma } from "@/lib/prisma";
import { formatCurrency, formatDate, getMonthLabel } from "@/lib/utils";
import { receiptItemsFromPayment } from "@/lib/invoices";
import { PaymentBadge } from "@/components/dashboard/payment-badge";

const METHOD: Record<string, string> = { gcash: "GCash", maya: "Maya", bank: "Bank", cash: "Cash" };

/**
 * Payments the tenant actually sent (not the unpaid reminder placeholders),
 * newest first: amount, month, paid/sent date, method, breakdown, status
 * (incl. "Not accepted" with the reason) and the receipt when there is one.
 */
export async function PaymentHistoryList({ tenantId, take }: { tenantId: string; take?: number }) {
  const all = await prisma.payment.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } });
  const sent = all.filter((p) => p.proofUrl || p.paidDate || p.rejectedReason || !["pending", "late"].includes(p.status));
  const rows = take ? sent.slice(0, take) : sent;
  const receipts = rows.length
    ? await prisma.invoice.findMany({ where: { tenantId, type: "receipt", paymentId: { in: rows.map((p) => p.id) } }, select: { paymentId: true, token: true } })
    : [];

  if (rows.length === 0) {
    return <p className="rounded-lg border border-dashed border-th-line px-4 py-6 text-center text-sm text-th-faint">No payments yet. Payments you send will show here.</p>;
  }
  return (
    <div className="space-y-2">
      {rows.map((p) => {
        const rejected = p.status === "pending" && !!p.rejectedReason;
        const receipt = receipts.find((r) => r.paymentId === p.id);
        const items = receiptItemsFromPayment(p);
        return (
          <div key={p.id} className="rounded-lg border border-th-line bg-th-surface px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-th-ink">{formatCurrency(p.amount)} · {getMonthLabel(p.month)}</p>
                <p className="text-xs text-th-faint">
                  {p.status === "approved" && p.paidDate ? `Paid ${formatDate(p.paidDate)}` : `Sent ${formatDate(p.createdAt)}`}
                  {p.method ? ` · ${METHOD[p.method] ?? p.method}` : ""}
                </p>
              </div>
              <PaymentBadge status={rejected ? "rejected" : p.status} />
            </div>
            {items.length > 1 && (
              <div className="mt-2 space-y-0.5 text-xs text-th-muted">
                {items.map((i) => (
                  <p key={i.label} className="flex justify-between"><span>{i.label}</span><span className="tabular-nums">{formatCurrency(i.amount)}</span></p>
                ))}
              </div>
            )}
            {rejected && <p className="mt-1 text-xs text-th-danger">Not accepted: {p.rejectedReason}</p>}
            {receipt && <a href={`/docs/${receipt.token}`} className="mt-1 inline-block text-xs text-th-accent hover:underline">View receipt</a>}
          </div>
        );
      })}
    </div>
  );
}

/** Totals for the History page header. */
export async function paymentTotals(tenantId: string) {
  const rows = await prisma.payment.findMany({ where: { tenantId, status: "approved" }, select: { amount: true, paidDate: true } });
  const year = new Date(Date.now() + 8 * 3600_000).getUTCFullYear();
  const sum = (xs: number[]) => Math.round(xs.reduce((s, x) => s + x, 0) * 100) / 100;
  return {
    allTime: sum(rows.map((r) => r.amount)),
    thisYear: sum(rows.filter((r) => r.paidDate && new Date(r.paidDate.getTime() + 8 * 3600_000).getUTCFullYear() === year).map((r) => r.amount)),
    count: rows.length,
    year,
  };
}
