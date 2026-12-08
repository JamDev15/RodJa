import { ownerAttention } from "@/lib/owner-notifications";
import { FeatureHelp } from "@/components/dashboard/feature-help";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatCurrency, getMonthLabel, getCurrentMonth } from "@/lib/utils";
import { ledgerRentSettled } from "@/lib/money-summary";
import { manilaMonth, moneyReceived, monthStart } from "@/lib/money-received";
import { shiftMonthKey } from "@/lib/due-dates";
import { computeUnpaidRows } from "@/lib/unpaid";
import { statementTenantIds, statementUnpaidRows } from "@/lib/unified-bills";
import { StatCard } from "@/components/dashboard/stat-card";
import { PaymentBadge } from "@/components/dashboard/payment-badge";
import { GettingStarted } from "@/components/dashboard/getting-started";
import { BillsByRoom } from "@/components/dashboard/bills-by-room";
import { DollarSign, Home, Users, AlertTriangle, CheckCircle, Clock } from "lucide-react";
import Link from "next/link";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { month: qMonth } = await searchParams;
  const session = await auth();
  const accountId = (session?.user as any)?.accountId;
  const currentMonth = getCurrentMonth();
  const now = new Date();
  // Month shown in "Bills by room" (?month=YYYY-MM), this month by default.
  const month = qMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(qMonth) ? qMonth : currentMonth;

  const [properties, allPayments, tenants, account, reminderConfig] = await Promise.all([
    prisma.property.findMany({
      where: { accountId },
      include: { units: { where: { removedAt: null }, include: { tenants: { where: { isActive: true } } } } },
    }),
    prisma.payment.findMany({
      where: { month: currentMonth, tenant: { unit: { property: { accountId } } } },
      include: { tenant: { include: { unit: { include: { property: true } } } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.tenant.findMany({
      where: { isActive: true, unit: { property: { accountId } } },
      include: { unit: { include: { property: true } } },
    }),
    prisma.account.findUnique({
      where: { id: accountId },
      select: { gcashNumber: true, mayaNumber: true, bankDetails: true },
    }),
    prisma.reminderConfig.findUnique({ where: { accountId } }),
  ]);

  const allUnits = properties.flatMap((p) => p.units);
  const totalUnits = allUnits.length;
  const occupiedUnits = allUnits.filter((u) => u.status === "occupied").length;
  const vacantUnits = allUnits.filter((u) => u.status === "vacant").length;

  // Tenants billed with Statements & billing are counted from their statements;
  // everyone else from the Monthly Bill Tracker / monthly payments.
  const onStatements = await statementTenantIds(accountId);
  const unpaidRows = [
    ...computeUnpaidRows(tenants.filter((t) => !onStatements.has(t.id)), allPayments, currentMonth, now),
    ...(await statementUnpaidRows(tenants.filter((t) => onStatements.has(t.id)), currentMonth, now)),
  ];

  // This month's tracker rows (rent marked paid there isn't pending/overdue).
  const ledgerRows = await prisma.monthlyLedger.findMany({ where: { tenantId: { in: tenants.map((t) => t.id) }, month: currentMonth } });

  // Collected this month = money received this month (whatever month the
  // bill was for): approved payments and bills marked paid in the tracker.
  const thisMonth = manilaMonth(now);
  const received = (await moneyReceived(accountId, monthStart(thisMonth), monthStart(shiftMonthKey(thisMonth, 1)))).filter((r) => r.total > 0.004);
  const collected = received.reduce((s, r) => s + r.total, 0);
  const collectedCount = received.length;
  const monthLedgers = ledgerRows.filter((l) => l.month === currentMonth);
  // A tenant whose rent is marked paid in the tracker isn't pending or overdue.
  const settled = new Set(monthLedgers.filter((l) => ledgerRentSettled(l)).map((l) => l.tenantId));
  const openRows = unpaidRows.filter((r) => !settled.has(r.tenantId));

  const pendingRows = openRows.filter((r) => r.status === "pending" || r.status === "submitted");
  const overdueRows = openRows.filter((r) => r.status === "late");
  const pending = pendingRows.reduce((s, r) => s + r.amount, 0);
  const overdue = overdueRows.reduce((s, r) => s + r.amount, 0);

  // Latest money in this month, plus payments waiting for your approval.
  const tenantById = new Map(tenants.map((t) => [t.id, t]));
  const place = (id: string) => { const t = tenantById.get(id); return t ? `${t.unit.property.name} – ${t.unit.unitNumber}` : "—"; };
  const recentPayments = [
    ...received.map((r, i) => ({ id: `r${i}`, at: r.at, tenantName: tenantById.get(r.tenantId)?.name ?? "Former tenant", unit: place(r.tenantId), amount: r.total, status: "approved", method: r.method ?? "—" })),
    ...allPayments.filter((p) => p.status === "submitted").map((p) => ({ id: p.id, at: p.createdAt, tenantName: p.tenant.name, unit: `${p.tenant.unit.property.name} – ${p.tenant.unit.unitNumber}`, amount: p.amount, status: p.status, method: p.method ?? "—" })),
    ...(await prisma.rentPayment.findMany({ where: { accountId, status: "PENDING" }, orderBy: { createdAt: "desc" }, take: 8 })).map((p) => ({ id: p.id, at: p.createdAt, tenantName: tenantById.get(p.tenantId)?.name ?? "Tenant", unit: place(p.tenantId), amount: p.amountCentavos / 100, status: "submitted", method: p.method })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, 8);

  const gettingStartedSteps = [
    {
      label: "Add your first property",
      description: "Register a property so you can start adding units to it.",
      href: "/dashboard/properties/new",
      done: properties.length > 0,
    },
    {
      label: "Add a unit",
      description: "Units are what tenants get assigned to, with their own rent amount.",
      href: properties[0] ? `/dashboard/properties/${properties[0].id}/units/new` : "/dashboard/properties",
      done: totalUnits > 0,
    },
    {
      label: "Add your first tenant",
      description: "Assign a tenant to a unit and set their portal PIN.",
      href: "/dashboard/tenants/new",
      done: tenants.length > 0,
    },
    {
      label: "Set up your payment info",
      description: "Add your GCash/Maya number or bank details so tenants know where to pay.",
      href: "/dashboard/settings",
      done: !!(account?.gcashNumber || account?.mayaNumber || account?.bankDetails),
    },
    {
      label: "Configure reminders",
      description: "Choose which channels (SMS, email, in-app) send payment reminders and when.",
      href: "/dashboard/reminders",
      done: !!reminderConfig,
    },
  ];

  const { payments: awaiting, repairs: newRepairs, statementPayments } = accountId ? await ownerAttention(accountId) : { payments: 0, repairs: 0, statementPayments: 0 };
  // Statements & billing proofs are reviewed on that page.
  const reviewHref = statementPayments > 0 && statementPayments === awaiting ? "/dashboard/collections" : "/dashboard/payments?status=submitted";

  return (
    <div className="space-y-8">
      <FeatureHelp feature="overview" />
      {awaiting > 0 && (
        <Link href={reviewHref} className="flex items-center justify-between gap-3 rounded-xl border border-th-due/40 bg-th-due-soft px-4 py-3 text-sm">
          <span className="font-medium text-th-ink">{awaiting} tenant payment{awaiting > 1 ? "s" : ""} waiting for your approval</span>
          <span className="shrink-0 font-medium text-th-accent">Review →</span>
        </Link>
      )}
      {newRepairs > 0 && (
        <Link href="/dashboard/operations/maintenance" className="flex items-center justify-between gap-3 rounded-xl border border-th-due/40 bg-th-due-soft px-4 py-3 text-sm">
          <span className="font-medium text-th-ink">{newRepairs} new repair request{newRepairs > 1 ? "s" : ""} from tenants</span>
          <span className="shrink-0 font-medium text-th-accent">Open →</span>
        </Link>
      )}
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-th-ink">Dashboard</h1>
        <p className="text-th-muted text-sm mt-1">{getMonthLabel(currentMonth)} Overview</p>
      </div>

      <GettingStarted steps={gettingStartedSteps} />

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard title="Collected" value={collected} icon={CheckCircle} isCurrency variant="success" trend={`${collectedCount} payments`} href="/dashboard/analytics" />
        <StatCard title="Pending" value={pending} icon={Clock} isCurrency variant="warning" trend={`${pendingRows.length} tenants`} href="/dashboard/unpaid?status=pending" />
        <StatCard title="Overdue" value={overdue} icon={AlertTriangle} isCurrency variant="danger" trend={`${overdueRows.length} tenants`} href="/dashboard/unpaid?status=late" />
        <StatCard title="Total Units" value={totalUnits} icon={Home} href="/dashboard/units" />
        <StatCard title="Occupied" value={occupiedUnits} icon={Users} variant="success" trend={`${vacantUnits} vacant`} href="/dashboard/units?status=occupied" />
        <StatCard title="Active Tenants" value={tenants.length} icon={Users} variant="default" href="/dashboard/tenants" />
      </div>

      {/* Every room's bills for a month: rent, electricity, water, other, unpaid from before */}
      <BillsByRoom accountId={accountId} month={month} now={now} />

      {/* Recent Payments */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-th-ink">Recent Payments</h2>
          <Link href="/dashboard/payments" className="text-sm text-th-accent hover:text-th-accent">View all →</Link>
        </div>
        <div className="rounded-xl border border-th-line overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-th-line bg-th-surface">
                <th className="text-left px-4 py-3 text-th-muted font-medium">Tenant</th>
                <th className="text-left px-4 py-3 text-th-muted font-medium hidden md:table-cell">Unit</th>
                <th className="text-left px-4 py-3 text-th-muted font-medium">Amount</th>
                <th className="text-left px-4 py-3 text-th-muted font-medium">Status</th>
                <th className="text-left px-4 py-3 text-th-muted font-medium hidden lg:table-cell">Method</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-th-line">
              {recentPayments.length === 0 && (
                <tr><td colSpan={5} className="text-center text-th-faint py-8">No payments this month</td></tr>
              )}
              {recentPayments.map((p) => (
                <tr key={p.id} className="hover:bg-th-raised transition-colors">
                  <td className="px-4 py-3 text-th-ink font-medium">{p.tenantName}</td>
                  <td className="px-4 py-3 text-th-muted hidden md:table-cell">{p.unit}</td>
                  <td className="px-4 py-3 text-th-ink">{formatCurrency(p.amount)}</td>
                  <td className="px-4 py-3"><PaymentBadge status={p.status} /></td>
                  <td className="px-4 py-3 text-th-muted hidden lg:table-cell capitalize">{p.method}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Quick Links */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { href: "/dashboard/properties", label: "Add Property", icon: Home },
          { href: "/dashboard/tenants", label: "Add Tenant", icon: Users },
          { href: "/dashboard/payments", label: "Record Payment", icon: DollarSign },
          { href: "/dashboard/reminders", label: "Reminders", icon: Clock },
        ].map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="flex flex-col items-center gap-2 rounded-xl border border-th-line bg-th-surface p-4 hover:bg-th-raised transition-colors text-center"
          >
            <Icon className="h-5 w-5 text-th-accent" />
            <span className="text-sm text-th-ink/80">{label}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
