import { prisma } from "@/lib/prisma";
import { formatCurrency, formatDate, getMonthLabel } from "@/lib/utils";
import { receiptItemsFromPayment } from "@/lib/invoices";
import { chargeKind } from "@/lib/money-received";
import { PaymentBadge } from "@/components/dashboard/payment-badge";

const METHOD: Record<string, string> = { gcash: "GCash", maya: "Maya", bank: "Bank", cash: "Cash", other: "Other" };
const KIND_LABEL = { rent: "Rent", electric: "Electricity", water: "Water", other: "Other" } as const;

interface Row {
  id: string;
  at: Date;
  title: string; // "₱5,900 · December 2026"
  when: string; // "Paid Dec 3, 2026 · GCash"
  status: string; // PaymentBadge status
  items: { label: string; amount: number }[];
  note: string | null; // rejection reason
  receiptHref: string | null;
}

/**
 * Every payment the tenant sent, newest first, whichever way their property
 * bills: monthly payments (Pay page) and Statements & billing payments.
 * Unpaid reminder placeholders aren't payments and are left out.
 */
async function historyRows(tenantId: string): Promise<Row[]> {
  const [monthly, statement] = await Promise.all([
    prisma.payment.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } }),
    prisma.rentPayment.findMany({
      where: { tenantId },
      orderBy: { createdAt: "desc" },
      include: { allocations: { where: { reversedAt: null }, select: { amountCentavos: true, charge: { select: { type: true, billingMonth: true } } } } },
    }),
  ]);
  const sent = monthly.filter((p) => p.proofUrl || p.paidDate || p.rejectedReason || !["pending", "late"].includes(p.status));
  const receipts = sent.length
    ? await prisma.invoice.findMany({ where: { tenantId, type: "receipt", paymentId: { in: sent.map((p) => p.id) } }, select: { paymentId: true, token: true } })
    : [];

  const rows: Row[] = sent.map((p) => {
    const rejected = p.status === "pending" && !!p.rejectedReason;
    const receipt = receipts.find((r) => r.paymentId === p.id);
    return {
      id: p.id,
      at: p.createdAt,
      title: `${formatCurrency(p.amount)} · ${getMonthLabel(p.month)}`,
      when: `${p.status === "approved" && p.paidDate ? `Paid ${formatDate(p.paidDate)}` : `Sent ${formatDate(p.createdAt)}`}${p.method ? ` · ${METHOD[p.method] ?? p.method}` : ""}`,
      status: rejected ? "rejected" : p.status,
      items: receiptItemsFromPayment(p).map((i) => ({ label: i.label, amount: i.amount })),
      note: rejected ? p.rejectedReason : null,
      receiptHref: receipt ? `/docs/${receipt.token}` : null,
    };
  });

  for (const p of statement) {
    const split = new Map<string, number>();
    const months = new Set<string>();
    for (const a of p.allocations) {
      const k = KIND_LABEL[chargeKind(a.charge.type)];
      split.set(k, (split.get(k) ?? 0) + a.amountCentavos / 100);
      months.add(a.charge.billingMonth);
    }
    const monthText = months.size ? [...months].sort().map(getMonthLabel).join(", ") : "";
    const status = p.status === "APPROVED" ? "approved" : p.status === "PENDING" ? "submitted" : p.status === "REJECTED" ? "rejected" : "reversed";
    rows.push({
      id: p.id,
      at: p.createdAt,
      title: `${formatCurrency(p.amountCentavos / 100)}${monthText ? ` · ${monthText}` : ""}`,
      when: `${p.status === "APPROVED" ? "Paid" : "Sent"} ${formatDate(p.paidOn)} · ${METHOD[p.method] ?? p.method}${p.receiptNumber ? ` · Receipt ${p.receiptNumber}` : ""}`,
      status,
      items: [...split.entries()].map(([label, amount]) => ({ label, amount })),
      note: p.status === "REJECTED" ? p.rejectedReason : p.status === "REVERSED" ? p.reversalReason : null,
      receiptHref: p.status === "APPROVED" && p.receiptNumber ? `/api/files/receipts/${p.id}` : null,
    });
  }
  return rows.sort((a, b) => b.at.getTime() - a.at.getTime());
}

export async function PaymentHistoryList({ tenantId, take }: { tenantId: string; take?: number }) {
  const all = await historyRows(tenantId);
  const rows = take ? all.slice(0, take) : all;
  if (rows.length === 0) {
    return <p className="rounded-lg border border-dashed border-th-line px-4 py-6 text-center text-sm text-th-faint">No payments yet. Payments you send will show here.</p>;
  }
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <div key={r.id} className="rounded-lg border border-th-line bg-th-surface px-4 py-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-th-ink">{r.title}</p>
              <p className="text-xs text-th-faint">{r.when}</p>
            </div>
            <PaymentBadge status={r.status} />
          </div>
          {r.items.length > 1 && (
            <div className="mt-2 space-y-0.5 text-xs text-th-muted">
              {r.items.map((i) => (
                <p key={i.label} className="flex justify-between"><span>{i.label}</span><span className="tabular-nums">{formatCurrency(i.amount)}</span></p>
              ))}
            </div>
          )}
          {r.note && <p className="mt-1 text-xs text-th-danger">{r.status === "reversed" ? "Reversed" : "Not accepted"}: {r.note}</p>}
          {r.receiptHref && <a href={r.receiptHref} className="mt-1 inline-block text-xs text-th-accent hover:underline">View receipt</a>}
        </div>
      ))}
    </div>
  );
}

/** Totals for the History page header (approved payments, both ways). */
export async function paymentTotals(tenantId: string) {
  const [monthly, statement] = await Promise.all([
    prisma.payment.findMany({ where: { tenantId, status: "approved" }, select: { amount: true, paidDate: true } }),
    prisma.rentPayment.findMany({ where: { tenantId, status: "APPROVED" }, select: { amountCentavos: true, paidOn: true } }),
  ]);
  const year = new Date(Date.now() + 8 * 3600_000).getUTCFullYear();
  const yearOf = (d: Date | null, dateOnly = false) => (d ? new Date(d.getTime() + (dateOnly ? 0 : 8 * 3600_000)).getUTCFullYear() : null);
  const rows = [
    ...monthly.map((r) => ({ amount: r.amount, year: yearOf(r.paidDate) })),
    ...statement.map((r) => ({ amount: r.amountCentavos / 100, year: yearOf(r.paidOn, true) })),
  ];
  const sum = (xs: number[]) => Math.round(xs.reduce((s, x) => s + x, 0) * 100) / 100;
  return {
    allTime: sum(rows.map((r) => r.amount)),
    thisYear: sum(rows.filter((r) => r.year === year).map((r) => r.amount)),
    count: rows.length,
    year,
  };
}
