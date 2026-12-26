import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatCurrency, formatDate, getMonthLabel } from "@/lib/utils";
import { Search } from "lucide-react";
import { PaymentBadge } from "@/components/dashboard/payment-badge";
import { ApprovePaymentButton } from "./approve-button";
import Link from "next/link";
import { paymentLines } from "@/lib/payment-bills";
import { matchesTenant, searchWords } from "@/lib/tenant-search";

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; status?: string; q?: string }>;
}) {
  const { month: qMonth, status: qStatus, q: qRaw } = await searchParams;
  const q = (qRaw ?? "").trim().slice(0, 80);
  const words = searchWords(q);
  const session = await auth();
  const accountId = (session?.user as any)?.accountId;
  // Every month by default, so a tenant's payment shows up whatever month it's for.
  const month = qMonth && /^\d{4}-\d{2}$/.test(qMonth) ? qMonth : "";

  const mine = { tenant: { unit: { property: { accountId } } } };
  const where: any = { ...mine };
  if (month) where.month = month;
  if (qStatus) where.status = qStatus;

  const [rows, waiting] = await Promise.all([
    prisma.payment.findMany({
      where,
      include: {
        tenant: { include: { unit: { include: { property: true } } } },
      },
      orderBy: { createdAt: "desc" },
      // A search looks further back so older payments of that room/tenant show.
      take: words.length ? 3000 : 300,
    }),
    prisma.payment.count({ where: { ...mine, status: "submitted" } }),
  ]);
  // Payments waiting for approval first, then newest first.
  const found = words.length
    ? rows.filter((p) => matchesTenant(words, { name: p.tenant.name, phone: p.tenant.phone, unitNumber: p.tenant.unit.unitNumber, propertyName: p.tenant.unit.property.name }))
    : rows;
  const payments = [...found.filter((p) => p.status === "submitted"), ...found.filter((p) => p.status !== "submitted")];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-th-ink">Payment history</h1>
          <p className="text-th-muted text-sm mt-1">{payments.length} records · {month ? getMonthLabel(month) : "all months"}{q ? ` · matching "${q}"` : ""}</p>
        </div>
        {/* Filters */}
        <div className="flex gap-2">
          <form className="flex flex-wrap gap-2">
            <div className="relative min-w-0 basis-full sm:basis-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-th-faint" />
              <input
                type="search"
                name="q"
                defaultValue={q}
                placeholder="Room 1, tenant name or phone"
                aria-label="Search payments by room or tenant"
                className="w-full rounded-lg border border-th-line bg-th-surface py-2 pl-9 pr-3 text-base sm:text-sm text-th-ink placeholder:text-th-faint focus:border-th-accent focus:outline-none"
              />
            </div>
            <input
              type="month"
              name="month"
              defaultValue={month}
              className="min-w-0 flex-1 rounded-lg border border-th-line bg-th-surface px-3 py-2 text-base sm:text-sm text-th-ink focus:border-th-accent focus:outline-none sm:flex-none"
            />
            <select
              name="status"
              defaultValue={qStatus ?? ""}
              className="min-w-0 flex-1 rounded-lg border border-th-line bg-th-surface px-3 py-2 text-base sm:text-sm text-th-ink focus:border-th-accent focus:outline-none sm:flex-none"
            >
              <option value="">All Status</option>
              <option value="pending">Pending</option>
              <option value="submitted">Submitted</option>
              <option value="approved">Approved</option>
              <option value="late">Late</option>
              <option value="waived">Waived</option>
            </select>
            <button type="submit" className="rounded-lg bg-th-brand px-4 py-2 text-sm text-th-on-brand hover:bg-th-brand-hover">
              Search
            </button>
            {(month || qStatus || q) && (
              <Link href="/dashboard/payments" className="rounded-lg border border-th-line px-4 py-2 text-sm text-th-muted hover:text-th-ink">
                Show all
              </Link>
            )}
          </form>
        </div>
      </div>

      {/* Pending Approvals Banner */}
      {waiting > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-th-accent/30 bg-th-brand-soft p-4">
          <p className="text-sm font-medium text-th-accent">
            {waiting} payment{waiting > 1 ? "s" : ""} from tenants waiting for your approval
          </p>
          {qStatus !== "submitted" && (
            <Link href="/dashboard/payments?status=submitted" className="text-sm font-medium text-th-accent underline">Show only these</Link>
          )}
        </div>
      )}

      <div className="rounded-xl border border-th-line overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-th-line bg-th-surface">
              <th className="text-left px-4 py-3 text-th-muted font-medium">Tenant</th>
              <th className="text-left px-4 py-3 text-th-muted font-medium hidden md:table-cell">Unit</th>
              <th className="text-left px-4 py-3 text-th-muted font-medium">Month</th>
              <th className="text-left px-4 py-3 text-th-muted font-medium">Amount</th>
              <th className="text-left px-4 py-3 text-th-muted font-medium">Status</th>
              <th className="text-left px-4 py-3 text-th-muted font-medium hidden lg:table-cell">Method</th>
              <th className="text-left px-4 py-3 text-th-muted font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-th-line">
            {payments.length === 0 && (
              <tr><td colSpan={7} className="text-center text-th-faint py-8">{q ? `No payments match "${q}"` : "No payments found"}</td></tr>
            )}
            {payments.map((p) => (
              <tr key={p.id} className="hover:bg-th-raised transition-colors">
                <td className="px-4 py-3">
                  <Link href={`/dashboard/tenants/${p.tenantId}`} className="font-medium text-th-ink hover:text-th-accent">
                    {p.tenant.name}
                  </Link>
                </td>
                <td className="px-4 py-3 text-th-muted hidden md:table-cell">
                  {p.tenant.unit.property.name} – {p.tenant.unit.unitNumber}
                </td>
                <td className="px-4 py-3 text-th-muted">{p.month}</td>
                <td className="px-4 py-3 text-th-ink font-medium">{formatCurrency(p.amount)}<span className="block text-xs font-normal text-th-muted">{paymentLines(p).map((l) => l.label).join(", ")}</span></td>
                <td className="px-4 py-3"><PaymentBadge status={p.status} /></td>
                <td className="px-4 py-3 text-th-muted hidden lg:table-cell capitalize">{p.method ?? "—"}</td>
                <td className="px-4 py-3">
                  {p.status === "submitted" && (
                    <ApprovePaymentButton
                      paymentId={p.id}
                      proofUrl={p.proofUrl}
                      tenantName={p.tenant.name}
                      amount={p.amount}
                      lines={paymentLines(p)}
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

