import { ownerAttention } from "@/lib/owner-notifications";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatCurrency, getMonthLabel, getCurrentMonth } from "@/lib/utils";
import { ledgerRentSettled } from "@/lib/money-summary";
import { manilaMonth, moneyReceived, monthStart } from "@/lib/money-received";
import { shiftMonthKey } from "@/lib/due-dates";
import { computeUnpaidRows } from "@/lib/unpaid";
import { statementTenantIds, statementUnpaidRows } from "@/lib/unified-bills";
import { disabledFeatures } from "@/lib/features";
import { PaymentBadge } from "@/components/dashboard/payment-badge";
import { GettingStarted } from "@/components/dashboard/getting-started";
import { BillsByRoom } from "@/components/dashboard/bills-by-room";
import { Banknote, Building2, ChevronRight, CircleCheck, UserPlus, Wrench } from "lucide-react";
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
  const openRows = unpaidRows.filter((r) => onStatements.has(r.tenantId) || !settled.has(r.tenantId));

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

  const off = await disabledFeatures(accountId);
  const gettingStartedSteps = [
    {
      label: "Add your first property",
      description: "Register a property so you can start adding units to it.",
      href: "/dashboard/properties/new",
      done: properties.length > 0,
    },
    {
      label: "Add a room",
      description: "Each room or unit has its own rent. Tenants are added to a room.",
      href: properties[0] ? `/dashboard/properties/${properties[0].id}/units/new` : "/dashboard/properties",
      done: totalUnits > 0,
    },
    {
      label: "Add your first tenant",
      description: "Put a tenant in a room and give them a PIN so they can see their bills.",
      href: "/dashboard/tenants/new",
      done: tenants.length > 0,
    },
    {
      label: "Set up your payment info",
      description: "Add your GCash/Maya number or bank details so tenants know where to pay.",
      href: "/dashboard/settings/payment-methods",
      done: !!(account?.gcashNumber || account?.mayaNumber || account?.bankDetails),
    },
    {
      label: "Set up reminders",
      description: "Choose how reminders go out (SMS, email or in the app) and when.",
      href: "/dashboard/reminders",
      done: !!reminderConfig,
    },
  ].filter((s) => s.href !== "/dashboard/reminders" || !off.has("reminders"));

  const { payments: awaiting, repairs: newRepairs, statementPayments } = accountId ? await ownerAttention(accountId) : { payments: 0, repairs: 0, statementPayments: 0 };
  // Statements & billing proofs are reviewed on that page.
  const reviewHref = statementPayments > 0 && statementPayments === awaiting ? "/dashboard/collections" : "/dashboard/payments?status=submitted";

  const setupDone = gettingStartedSteps.every((s) => s.done);
  // Everything that needs the landlord today, most urgent first.
  const attention = [
    awaiting > 0 && { key: "approve", href: reviewHref, text: `${awaiting} payment${awaiting > 1 ? "s" : ""} waiting for your approval`, action: "Review" },
    overdueRows.length > 0 && { key: "late", href: "/dashboard/unpaid?status=late", text: `${overdueRows.length} tenant${overdueRows.length > 1 ? "s are" : " is"} overdue (${formatCurrency(overdue)})`, action: "See who" },
    newRepairs > 0 && !off.has("operations") && { key: "repairs", href: "/dashboard/operations/maintenance", text: `${newRepairs} new repair request${newRepairs > 1 ? "s" : ""} from tenants`, action: "Open" },
  ].filter((a): a is { key: string; href: string; text: string; action: string } => !!a);
  const toCollect = pending + overdue;
  const quickActions = [
    { href: "/dashboard/unpaid", label: "Collect payments", icon: Banknote },
    { href: "/dashboard/tenants/new", label: "Add a tenant", icon: UserPlus },
    { href: properties.length === 1 ? `/dashboard/properties/${properties[0].id}/units/new` : "/dashboard/properties", label: "Add a room", icon: Building2 },
    ...(off.has("operations") ? [] : [{ href: "/dashboard/operations/maintenance", label: "Repairs", icon: Wrench }]),
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-th-ink">Home</h1>
        <p className="mt-1 text-sm text-th-muted">{getMonthLabel(currentMonth)}</p>
      </div>

      {(attention.length > 0 || setupDone) && (
        <section aria-labelledby="attention-title">
          <h2 id="attention-title" className="mb-3 text-lg font-semibold text-th-ink">Needs your attention</h2>
          {attention.length === 0 ? (
            <p className="flex items-center gap-3 rounded-xl border border-th-line bg-th-surface px-4 py-3.5 text-sm text-th-muted">
              <CircleCheck className="h-5 w-5 shrink-0 text-th-paid" aria-hidden /> Nothing right now. No payments to approve, no late rent.
            </p>
          ) : (
            <ul className="divide-y divide-th-line overflow-hidden rounded-xl border border-th-line bg-th-surface">
              {attention.map((a) => (
                <li key={a.key}>
                  <Link href={a.href} className="flex min-h-14 items-center gap-3 px-4 py-3 text-sm hover:bg-th-raised">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${a.key === "late" ? "bg-th-danger" : "bg-th-due"}`} aria-hidden />
                    <span className="min-w-0 flex-1 font-medium text-th-ink">{a.text}</span>
                    <span className="flex shrink-0 items-center gap-1 font-medium text-th-accent">{a.action} <ChevronRight className="h-4 w-4" aria-hidden /></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <GettingStarted steps={gettingStartedSteps} />

      <nav className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Quick actions">
        {quickActions.map(({ href, label, icon: Icon }) => (
          <Link key={label} href={href} className="flex min-h-14 items-center gap-3 rounded-xl border border-th-line bg-th-surface px-4 py-3 text-sm font-medium text-th-ink hover:bg-th-raised">
            <Icon className="h-5 w-5 shrink-0 text-th-accent" aria-hidden />
            {label}
          </Link>
        ))}
      </nav>

      <section aria-labelledby="money-title">
        <h2 id="money-title" className="mb-3 text-lg font-semibold text-th-ink">Money overview</h2>
        <div className="overflow-hidden rounded-xl border border-th-line bg-th-surface">
          <div className="grid divide-y divide-th-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            {[
              { label: "Cash received", value: collected, note: `${collectedCount} payment${collectedCount === 1 ? "" : "s"}`, href: "/dashboard/analytics", tone: "text-th-paid" },
              { label: "Upcoming / review", value: pending, note: `${pendingRows.length} tenant${pendingRows.length === 1 ? "" : "s"}`, href: "/dashboard/unpaid?status=pending", tone: "text-th-ink" },
              { label: "Overdue", value: overdue, note: `${overdueRows.length} tenant${overdueRows.length === 1 ? "" : "s"}`, href: "/dashboard/unpaid?status=late", tone: overdue > 0 ? "text-th-danger" : "text-th-ink" },
            ].map((m) => (
              <Link key={m.label} href={m.href} className="flex items-center justify-between gap-3 p-4 hover:bg-th-raised sm:block sm:p-5">
                <span className="block text-sm text-th-muted">{m.label}<span className="block text-xs sm:hidden">{m.note}</span></span>
                <span className={`tabular block text-xl font-bold sm:mt-1 sm:text-2xl ${m.tone}`}>{formatCurrency(m.value)}</span>
                <span className="mt-1 hidden text-xs text-th-muted sm:block">{m.note}</span>
              </Link>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-th-line px-4 py-3 sm:px-5 text-sm">
            <p className="text-th-muted"><strong className="text-th-ink">{formatCurrency(toCollect)}</strong> outstanding rent and statement balances</p>
            <Link href="/dashboard/unpaid" className="font-medium text-th-accent hover:underline">View collections</Link>
          </div>
          <p className="border-t border-th-line px-4 py-2.5 text-xs text-th-muted sm:px-5">Cash received includes all payments received this calendar month, even for earlier bills. Outstanding reflects rent for {getMonthLabel(currentMonth)} and open statement balances, including any carried balance.</p>
        </div>
        <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-th-muted">
          <Link href="/dashboard/units" className="py-1 hover:text-th-ink"><strong className="text-th-ink">{totalUnits}</strong> room{totalUnits === 1 ? "" : "s"}</Link>
          <Link href="/dashboard/units?status=occupied" className="py-1 hover:text-th-ink"><strong className="text-th-ink">{occupiedUnits}</strong> occupied</Link>
          <Link href="/dashboard/units?status=vacant" className="py-1 hover:text-th-ink"><strong className="text-th-ink">{vacantUnits}</strong> vacant</Link>
          <Link href="/dashboard/tenants" className="py-1 hover:text-th-ink"><strong className="text-th-ink">{tenants.length}</strong> tenant{tenants.length === 1 ? "" : "s"}</Link>
        </p>
      </section>

      {/* Every room's bills for a month: rent, electricity, water, other, unpaid from before */}
      <BillsByRoom accountId={accountId} month={month} now={now} />

      {/* Recent Payments */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-th-ink">Recent payments</h2>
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
    </div>
  );
}

