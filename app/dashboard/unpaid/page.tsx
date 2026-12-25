import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { CircleCheck } from "lucide-react";
import { formatCurrency, formatDate, getCurrentMonth, getMonthLabel } from "@/lib/utils";
import { computeUnpaidRows } from "@/lib/unpaid";
import { statementTenantIds, statementUnpaidRows } from "@/lib/unified-bills";
import { ledgerRentSettled } from "@/lib/money-summary";

export default async function UnpaidPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const session = await auth();
  const accountId = (session?.user as any)?.accountId;
  const currentMonth = getCurrentMonth();
  const now = new Date();

  const [tenants, currentMonthPayments] = await Promise.all([
    prisma.tenant.findMany({
      where: { isActive: true, unit: { property: { accountId } } },
      include: { unit: { include: { property: true } } },
    }),
    prisma.payment.findMany({
      where: { month: currentMonth, tenant: { unit: { property: { accountId } } } },
    }),
  ]);

  // Same rules as the Dashboard cards: rent marked paid in the Monthly Bill
  // Tracker isn't unpaid, and Statements & billing tenants come from their statements.
  const onStatements = await statementTenantIds(accountId);
  const ledgers = await prisma.monthlyLedger.findMany({ where: { tenantId: { in: tenants.map((t) => t.id) }, month: currentMonth } });
  const settled = new Set(ledgers.filter((l) => ledgerRentSettled(l)).map((l) => l.tenantId));
  const allRows = [
    ...computeUnpaidRows(tenants.filter((t) => !onStatements.has(t.id)), currentMonthPayments, currentMonth, now).filter((r) => !settled.has(r.tenantId)),
    ...(await statementUnpaidRows(tenants.filter((t) => onStatements.has(t.id)), currentMonth, now)),
  ].sort((a, b) => b.daysOverdue - a.daysOverdue);
  // "pending" also covers proofs sent and waiting for review, like the Home totals.
  const late = allRows.filter((r) => r.status === "late");
  const pending = allRows.filter((r) => r.status !== "late");
  const view = status === "late" || status === "pending" ? status : "all";
  const rows = view === "late" ? late : view === "pending" ? pending : allRows;
  const total = rows.reduce((s, r) => s + r.amount, 0);
  const tabs = [
    { key: "all", label: "Everyone", count: allRows.length, href: "/dashboard/unpaid" },
    { key: "late", label: "Late", count: late.length, href: "/dashboard/unpaid?status=late" },
    { key: "pending", label: "Not late yet", count: pending.length, href: "/dashboard/unpaid?status=pending" },
  ];
  // Where a payment is recorded: the tenant's bill tracker, or their
  // Statements & billing page.
  const payHref = (id: string) => (onStatements.has(id) ? `/dashboard/collections/tenants/${id}` : `/dashboard/tenants/${id}?pay=${currentMonth}`);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-th-ink">Who hasn&apos;t paid</h1>
        <p className="text-th-muted text-sm mt-1">{getMonthLabel(currentMonth)}. {rows.length} tenant{rows.length === 1 ? "" : "s"}, {formatCurrency(total)} to collect. Tap &quot;Record payment&quot; when someone pays you.</p>
      </div>

      <nav className="inline-flex max-w-full gap-1 overflow-x-auto rounded-lg border border-th-line bg-th-surface p-1 text-sm" aria-label="Which tenants">
        {tabs.map((t) => (
          <Link key={t.key} href={t.href} aria-current={t.key === view ? "page" : undefined}
            className={`flex min-h-10 items-center whitespace-nowrap rounded-md px-3 font-medium ${t.key === view ? "bg-th-brand text-th-on-brand" : "text-th-muted hover:text-th-ink"}`}>
            {t.label} ({t.count})
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-th-line py-16 text-center">
          <CircleCheck className="mb-3 h-10 w-10 text-th-paid" aria-hidden />
          <p className="font-medium text-th-ink">{tenants.length === 0 ? "No tenants yet" : "No one here"}</p>
          <p className="text-sm text-th-muted">{tenants.length === 0 ? <Link href="/dashboard/tenants/new" className="text-th-accent hover:underline">Add your first tenant</Link> : view === "late" ? "No one is late." : "Everyone on this list is paid up."}</p>
        </div>
      ) : (
        <ul className="divide-y divide-th-line overflow-hidden rounded-xl border border-th-line bg-th-surface">
          {rows.map((r) => (
            <li key={r.tenantId} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5 text-sm">
              <div className="min-w-0 flex-1 basis-40">
                <Link href={`/dashboard/tenants/${r.tenantId}`} className="font-medium text-th-ink hover:text-th-accent">{r.tenantName}</Link>
                <p className="text-th-muted">{r.unitLabel}</p>
              </div>
              <div className="text-right sm:w-44">
                <p className="tabular font-semibold text-th-ink">{formatCurrency(r.amount)}</p>
                <p className={r.status === "late" ? "text-th-danger" : "text-th-muted"}>
                  {r.status === "submitted" ? "Proof sent" : r.daysOverdue > 0 ? `${r.daysOverdue} day${r.daysOverdue === 1 ? "" : "s"} late` : `Due ${formatDate(r.dueDate)}`}
                </p>
              </div>
              <Link href={r.status === "submitted" ? (onStatements.has(r.tenantId) ? "/dashboard/collections" : "/dashboard/payments?status=submitted") : payHref(r.tenantId)}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-th-line px-4 font-medium text-th-ink hover:bg-th-raised sm:w-40">
                {r.status === "submitted" ? "Review proof" : "Record payment"}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
