import { ownerAttention } from "@/lib/owner-notifications";
import { FeatureHelp } from "@/components/dashboard/feature-help";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatCurrency, formatDate, getMonthLabel, getCurrentMonth } from "@/lib/utils";
import { ledgerRentSettled } from "@/lib/money-summary";
import { manilaMonth, moneyReceived, monthStart } from "@/lib/money-received";
import { shiftMonthKey } from "@/lib/due-dates";
import { computeUnpaidRows } from "@/lib/unpaid";
import { tenantOutstanding } from "@/lib/ledger-balance";
import { StatCard } from "@/components/dashboard/stat-card";
import { PaymentBadge } from "@/components/dashboard/payment-badge";
import { GettingStarted } from "@/components/dashboard/getting-started";
import { DollarSign, Home, Users, AlertTriangle, CheckCircle, Clock } from "lucide-react";
import Link from "next/link";

const RENT_STATUS = {
  paid: { label: "Paid", cls: "bg-th-paid-soft text-th-paid" },
  waiting: { label: "Waiting approval", cls: "bg-th-due-soft text-th-due" },
  due: { label: "Not paid yet", cls: "bg-th-raised text-th-muted" },
  late: { label: "Late", cls: "bg-th-danger-soft text-th-danger" },
  partly: { label: "Partly paid", cls: "bg-th-due-soft text-th-due" },
} as const;

const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;

export default async function DashboardPage() {
  const session = await auth();
  const accountId = (session?.user as any)?.accountId;
  const currentMonth = getCurrentMonth();
  const now = new Date();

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

  const unpaidRows = computeUnpaidRows(tenants, allPayments, currentMonth, now);

  // Unpaid bills in each tenant's Monthly Bill Tracker (rent, electric, water,
  // other, carry-over), added up the same way as "Total outstanding" there.
  const ledgerRows = await prisma.monthlyLedger.findMany({ where: { tenantId: { in: tenants.map((t) => t.id) } } });
  const ledgerByTenant = new Map<string, typeof ledgerRows>();
  for (const r of ledgerRows) ledgerByTenant.set(r.tenantId, [...(ledgerByTenant.get(r.tenantId) ?? []), r]);
  const manilaMonth = (d: Date) => new Date(d.getTime() + 8 * 3600_000).toISOString().slice(0, 7);
  const billsOwed = tenants
    .map((t) => ({ t, o: tenantOutstanding(ledgerByTenant.get(t.id) ?? [], manilaMonth(t.moveInDate), manilaMonth(now)) }))
    .filter((x) => x.o.all > 0.004)
    .sort((a, b) => b.o.all - a.o.all);
  const billsOwedTotal = billsOwed.reduce((s, x) => s + x.o.all, 0);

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

  // Every active tenant's rent and whether this month's rent is in.
  const unpaidBy = new Map(unpaidRows.map((r) => [r.tenantId, r.status]));
  const ledgerNow = new Map(monthLedgers.map((l) => [l.tenantId, l]));
  const rentList = tenants
    .map((t) => {
      const l = ledgerNow.get(t.id);
      const st = unpaidBy.get(t.id);
      const status: keyof typeof RENT_STATUS = settled.has(t.id)
        ? "paid"
        : st === "submitted"
          ? "waiting"
          : st === "late"
            ? "late"
            : st === "pending"
              ? "due"
              : allPayments.some((p) => p.tenantId === t.id && (p.status === "approved" || p.status === "waived"))
                ? "paid"
                : "due";
      // This month's bills from the tracker: amount and whether it's paid.
      const bill = (amount: number | null | undefined, paid: boolean | undefined, paidAmount: number | null | undefined) => {
        const a = amount ?? 0;
        return { amount: a, paid: a > 0 && (paidAmount != null ? paidAmount >= a - 0.004 : !!paid) };
      };
      const rentBill = l?.rentAmount != null
        ? bill(l.rentAmount, l.rentPaid, l.rentPaidAmount)
        : { amount: t.unit.rentAmount, paid: status === "paid" };
      const other = bill((l?.otherAmount ?? 0) + (l?.balance ?? 0), l ? (l.otherAmount ? l.otherPaid : true) && (l.balance ? l.balancePaid : true) : false, null);
      const lines = [rentBill, bill(l?.electricAmount, l?.electricPaid, l?.electricPaidAmount), bill(l?.waterAmount, l?.waterPaid, l?.waterPaidAmount), other];
      const total = lines.reduce((s, x) => s + x.amount, 0);
      const unpaid = lines.reduce((s, x) => s + (x.paid ? 0 : x.amount), 0);
      return {
        id: t.id,
        name: t.name,
        unit: `${t.unit.property.name} – ${t.unit.unitNumber}`,
        sortKey: [t.unit.property.name, t.unit.unitNumber.padStart(6, "0")].join("|"),
        dueDay: t.dueDay,
        lines,
        total,
        unpaid,
        // "Paid" only when every bill this month is paid; rent alone isn't enough.
        status: (status === "waiting" ? "waiting"
          : total > 0 && unpaid <= 0.004 ? "paid"
          : status === "late" ? "late"
          : unpaid < total - 0.004 ? "partly"
          : "due") as keyof typeof RENT_STATUS,
      };
    })
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey, undefined, { numeric: true }));
  const sumOf = (i: number) => rentList.reduce((s, r) => s + r.lines[i].amount, 0);
  const billTotals = {
    rent: sumOf(0), electric: sumOf(1), water: sumOf(2), other: sumOf(3),
    total: rentList.reduce((s, r) => s + r.total, 0),
    unpaid: rentList.reduce((s, r) => s + r.unpaid, 0),
  };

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

  const { payments: awaiting, repairs: newRepairs } = accountId ? await ownerAttention(accountId) : { payments: 0, repairs: 0 };

  return (
    <div className="space-y-8">
      <FeatureHelp feature="overview" />
      {awaiting > 0 && (
        <Link href="/dashboard/payments?status=submitted" className="flex items-center justify-between gap-3 rounded-xl border border-th-due/40 bg-th-due-soft px-4 py-3 text-sm">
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

      {/* Every room's bills this month, at a glance */}
      {rentList.length > 0 && (
        <div>
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold text-th-ink">{getMonthLabel(currentMonth)} bills by room</h2>
            <span className="text-sm text-th-faint">
              {formatCurrency(billTotals.total)} billed · {rentList.length} tenant{rentList.length === 1 ? "" : "s"} · <span className="text-th-paid">✓ paid</span>
            </span>
          </div>
          <div className="rounded-xl border border-th-line overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-th-line bg-th-surface">
                  <th className="text-left px-4 py-3 text-th-muted font-medium">Room</th>
                  <th className="text-left px-4 py-3 text-th-muted font-medium">Tenant</th>
                  <th className="text-right px-4 py-3 text-th-muted font-medium">Rent</th>
                  <th className="text-right px-4 py-3 text-th-muted font-medium">Electric</th>
                  <th className="text-right px-4 py-3 text-th-muted font-medium">Water</th>
                  <th className="text-right px-4 py-3 text-th-muted font-medium">Other</th>
                  <th className="text-right px-4 py-3 text-th-muted font-medium">Total</th>
                  <th className="text-left px-4 py-3 text-th-muted font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-th-line">
                {rentList.map((r) => (
                  <tr key={r.id} className="hover:bg-th-raised transition-colors">
                    <td className="px-4 py-3 text-th-muted whitespace-nowrap">{r.unit}</td>
                    <td className="px-4 py-3">
                      <Link href={`/dashboard/tenants/${r.id}`} className="font-medium text-th-ink hover:text-th-accent">{r.name}</Link>
                      <span className="block text-xs text-th-faint">due every {ordinal(r.dueDay)}</span>
                    </td>
                    {r.lines.map((l, i) => (
                      <td key={i} className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                        {l.amount > 0 ? (
                          <span className={l.paid ? "text-th-paid" : "text-th-ink"} title={l.paid ? "Paid" : "Not paid yet"}>
                            {formatCurrency(l.amount)}{l.paid && " ✓"}
                          </span>
                        ) : (
                          <span className="text-th-faint">—</span>
                        )}
                      </td>
                    ))}
                    <td className="px-4 py-3 text-right font-semibold text-th-ink tabular-nums whitespace-nowrap">
                      {formatCurrency(r.total)}
                      {r.unpaid > 0.004 && r.unpaid < r.total - 0.004 && <span className="block text-xs font-normal text-th-due">{formatCurrency(r.unpaid)} left</span>}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${RENT_STATUS[r.status].cls}`}>{RENT_STATUS[r.status].label}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-th-line bg-th-surface font-semibold text-th-ink">
                  <td className="px-4 py-3" colSpan={2}>Total</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(billTotals.rent)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(billTotals.electric)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(billTotals.water)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(billTotals.other)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(billTotals.total)}</td>
                  <td className="px-4 py-3 text-xs font-normal text-th-faint whitespace-nowrap">{formatCurrency(billTotals.unpaid)} not paid</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="mt-2 text-xs text-th-faint">From each tenant&apos;s Monthly Bill Tracker for {getMonthLabel(currentMonth)}; rent shows the unit&apos;s rent until a bill is added. Green ✓ = paid.</p>
        </div>
      )}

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

      {/* Monthly Bill Tracker: unpaid bills */}
      {billsOwed.length > 0 && (
        <div>
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold text-th-ink">Unpaid bills</h2>
            <span className="text-sm text-th-faint">
              {formatCurrency(billsOwedTotal)} · {billsOwed.length} tenant{billsOwed.length === 1 ? "" : "s"} · from each tenant&apos;s Monthly Bill Tracker
            </span>
          </div>
          <div className="rounded-xl border border-th-line overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-th-line bg-th-surface">
                  <th className="text-left px-4 py-3 text-th-muted font-medium">Tenant</th>
                  <th className="text-left px-4 py-3 text-th-muted font-medium hidden md:table-cell">Unit</th>
                  <th className="text-left px-4 py-3 text-th-muted font-medium">What&apos;s unpaid</th>
                  <th className="text-right px-4 py-3 text-th-muted font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-th-line">
                {billsOwed.map(({ t, o }) => (
                  <tr key={t.id} className="hover:bg-th-raised transition-colors">
                    <td className="px-4 py-3 text-th-ink font-medium">
                      <Link href={`/dashboard/tenants/${t.id}`} className="hover:text-th-accent">{t.name}</Link>
                    </td>
                    <td className="px-4 py-3 text-th-muted hidden md:table-cell">{t.unit.property.name} – {t.unit.unitNumber}</td>
                    <td className="px-4 py-3 text-th-muted">
                      {[
                        o.rent > 0 && `Rent ${formatCurrency(o.rent)}`,
                        o.electric > 0 && `Electric ${formatCurrency(o.electric)}`,
                        o.water > 0 && `Water ${formatCurrency(o.water)}`,
                        o.other > 0 && `Other ${formatCurrency(o.other)}`,
                        o.carry > 0 && `Carry-over ${formatCurrency(o.carry)}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-th-due">{formatCurrency(o.all)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-th-faint">When a tenant pays, open their page and tap &quot;mark paid&quot; on the bill. It drops off this list.</p>
        </div>
      )}

      {/* Unpaid / Pending / Overdue Tenants */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-th-ink">Who Hasn&apos;t Paid</h2>
          <span className="text-sm text-th-faint">{openRows.length} tenant{openRows.length === 1 ? "" : "s"}</span>
        </div>
        <div className="rounded-xl border border-th-line overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-th-line bg-th-surface">
                <th className="text-left px-4 py-3 text-th-muted font-medium">Tenant</th>
                <th className="text-left px-4 py-3 text-th-muted font-medium hidden md:table-cell">Unit</th>
                <th className="text-left px-4 py-3 text-th-muted font-medium">Amount</th>
                <th className="text-left px-4 py-3 text-th-muted font-medium">Due Date</th>
                <th className="text-left px-4 py-3 text-th-muted font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-th-line">
              {openRows.length === 0 && (
                <tr><td colSpan={5} className="text-center text-th-faint py-8">Everyone&apos;s paid up 🎉</td></tr>
              )}
              {openRows.map((r) => (
                <tr key={r.tenantId} className="hover:bg-th-raised transition-colors">
                  <td className="px-4 py-3 text-th-ink font-medium">
                    <Link href={`/dashboard/tenants/${r.tenantId}`} className="hover:text-th-accent">{r.tenantName}</Link>
                  </td>
                  <td className="px-4 py-3 text-th-muted hidden md:table-cell">{r.unitLabel}</td>
                  <td className="px-4 py-3 text-th-ink">{formatCurrency(r.amount)}</td>
                  <td className="px-4 py-3 text-th-muted">
                    {formatDate(r.dueDate)}
                    {r.daysOverdue > 0 && (
                      <span className="text-th-danger text-xs ml-1">({r.daysOverdue}d overdue)</span>
                    )}
                  </td>
                  <td className="px-4 py-3"><PaymentBadge status={r.status} /></td>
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
