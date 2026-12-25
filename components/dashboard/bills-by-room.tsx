import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { formatCurrency, getMonthLabel } from "@/lib/utils";
import { dueDateForMonth, daysBetween, shiftMonthKey } from "@/lib/due-dates";
import { billBalance, tenantOutstanding } from "@/lib/ledger-balance";
import { ledgerRentSettled } from "@/lib/money-summary";
import { BILL_KINDS, statementMonths, statementTenantIds } from "@/lib/unified-bills";

// One table for the Dashboard: every room's bills for a chosen month (rent,
// electricity, water, other), what's paid, what's still unpaid from earlier
// months, the due date and a status. Replaces the separate "Unpaid bills" and
// "Who hasn't paid" lists, which showed the same tenants twice.

const STATUS = {
  paid: { label: "Paid", cls: "bg-th-paid-soft text-th-paid" },
  partly: { label: "Partly paid", cls: "bg-th-due-soft text-th-due" },
  waiting: { label: "Waiting approval", cls: "bg-th-due-soft text-th-due" },
  due: { label: "Not paid yet", cls: "bg-th-raised text-th-muted" },
  late: { label: "Late", cls: "bg-th-danger-soft text-th-danger" },
  none: { label: "No bills", cls: "bg-th-raised text-th-faint" },
} as const;
type Status = keyof typeof STATUS;

const monthOf = (d: Date) => new Date(d.getTime() + 8 * 3600_000).toISOString().slice(0, 7);

export async function BillsByRoom({ accountId, month, now }: { accountId: string; month: string; now: Date }) {
  const thisMonth = monthOf(now);
  const tenants = await prisma.tenant.findMany({
    where: { deletedAt: null, unit: { property: { accountId } } },
    include: { unit: { include: { property: { select: { name: true } } } } },
  });
  // Everyone who lived there that month: active now, or moved out after it began.
  const shown = tenants.filter((t) => monthOf(t.moveInDate) <= month && (t.isActive || (t.moveOutDate && monthOf(t.moveOutDate) >= month)));
  const ids = shown.map((t) => t.id);
  const [ledgers, payments, oldUnpaid] = await Promise.all([
    prisma.monthlyLedger.findMany({ where: { tenantId: { in: ids }, month: { lte: month } } }),
    prisma.payment.findMany({ where: { tenantId: { in: ids }, month }, select: { tenantId: true, status: true, amount: true } }),
    // Rent billed the simple way (no tracker month) and never paid, from earlier months.
    prisma.payment.findMany({ where: { tenantId: { in: ids }, month: { lt: month }, status: { in: ["pending", "late"] } }, select: { tenantId: true, month: true, amount: true } }),
  ]);
  // Properties on Statements & billing: bills come from their statements.
  const onStatements = await statementTenantIds(accountId);
  const stmt = await statementMonths(ids.filter((id) => onStatements.has(id)), month);
  const byTenant = new Map<string, typeof ledgers>();
  for (const l of ledgers) byTenant.set(l.tenantId, [...(byTenant.get(l.tenantId) ?? []), l]);

  const rows = shown
    .map((t) => {
      const sm = stmt.get(t.id);
      if (sm) {
        const lines = BILL_KINDS.map((k) => sm.lines[k]);
        const total = lines.reduce((s, x) => s + x.amount, 0);
        const unpaid = lines.reduce((s, x) => s + x.unpaid, 0);
        const earlier = Math.max(0, sm.earlier.all - sm.credit);
        const earlierParts = [
          sm.earlier.rent && `Rent ${formatCurrency(sm.earlier.rent)}`,
          sm.earlier.electric && `Electric ${formatCurrency(sm.earlier.electric)}`,
          sm.earlier.water && `Water ${formatCurrency(sm.earlier.water)}`,
          sm.earlier.other && `Other ${formatCurrency(sm.earlier.other)}`,
          sm.credit > 0.004 && `Credit −${formatCurrency(sm.credit)}`,
        ].filter(Boolean) as string[];
        const due = sm.due ?? dueDateForMonth(month, t.dueDay);
        const overdueDays = daysBetween(now, due);
        const owe = Math.max(0, unpaid + earlier);
        const status: Status = total + earlier <= 0.004 ? "none"
          : owe <= 0.004 ? "paid"
          : sm.waiting ? "waiting"
          : (unpaid > 0.004 && overdueDays > 0) || (earlier > 0.004 && unpaid <= 0.004) ? "late"
          : unpaid < total - 0.004 ? "partly"
          : "due";
        return {
          id: t.id, name: t.name, room: `${t.unit.property.name} – ${t.unit.unitNumber}`,
          sortKey: `${t.unit.property.name}|${t.unit.unitNumber.padStart(6, "0")}`,
          due, overdueDays, lines, total, unpaid, earlier, earlierParts, owe, status,
        };
      }
      const all = byTenant.get(t.id) ?? [];
      const l = all.find((x) => x.month === month);
      const pays = payments.filter((p) => p.tenantId === t.id);
      const approved = pays.some((p) => p.status === "approved" || p.status === "waived");
      const waiting = pays.some((p) => p.status === "submitted");

      const bill = (amount: number | null | undefined, paidAmount: number | null | undefined, paid: boolean) => {
        const a = amount ?? 0;
        return { amount: a, unpaid: billBalance(a, paidAmount ?? null, paid) };
      };
      // Rent: the tracker's amount for the month, else the unit's rent (paid if
      // that month's payment was approved).
      const rent = l
        ? { amount: l.rentAmount ?? 0, unpaid: ledgerRentSettled(l) ? 0 : billBalance(l.rentAmount, l.rentPaidAmount, l.rentPaid) }
        : { amount: t.unit.rentAmount, unpaid: approved ? 0 : t.unit.rentAmount };
      const lines = [
        rent,
        bill(l?.electricAmount, l?.electricPaidAmount, l?.electricPaid ?? false),
        bill(l?.waterAmount, l?.waterPaidAmount, l?.waterPaid ?? false),
        bill(l?.otherAmount, l?.otherPaidAmount, l?.otherPaid ?? false),
      ];
      const total = lines.reduce((s, x) => s + x.amount, 0);
      const unpaid = lines.reduce((s, x) => s + x.unpaid, 0);
      // Still unpaid from earlier months (and carry-over typed into this month).
      const earlierO = tenantOutstanding(all, monthOf(t.moveInDate), shiftMonthKey(month, -1));
      const trackerMonths = new Set(all.map((x) => x.month));
      for (const p of oldUnpaid) {
        if (p.tenantId !== t.id || trackerMonths.has(p.month) || p.month < monthOf(t.moveInDate)) continue;
        earlierO.rent += p.amount;
        earlierO.all += p.amount;
      }
      const carry = l && !l.balancePaid ? l.balance || 0 : 0;
      const earlier = earlierO.all + carry;
      const earlierParts = [
        earlierO.rent && `Rent ${formatCurrency(earlierO.rent)}`,
        earlierO.electric && `Electric ${formatCurrency(earlierO.electric)}`,
        earlierO.water && `Water ${formatCurrency(earlierO.water)}`,
        earlierO.other && `Other ${formatCurrency(earlierO.other)}`,
        earlierO.carry + carry && `Carry-over ${formatCurrency(earlierO.carry + carry)}`,
      ].filter(Boolean) as string[];

      const due = dueDateForMonth(month, t.dueDay);
      const overdueDays = daysBetween(now, due);
      const owe = unpaid + earlier;
      const status: Status = total + earlier <= 0.004 ? "none"
        : owe <= 0.004 ? "paid"
        : waiting ? "waiting"
        : unpaid > 0.004 && overdueDays > 0 ? "late"
        : earlier > 0.004 && unpaid <= 0.004 ? "late"
        : unpaid < total - 0.004 ? "partly"
        : "due";
      return {
        id: t.id,
        name: t.name,
        room: `${t.unit.property.name} – ${t.unit.unitNumber}`,
        sortKey: `${t.unit.property.name}|${t.unit.unitNumber.padStart(6, "0")}`,
        due,
        overdueDays,
        lines,
        total,
        unpaid,
        earlier,
        earlierParts,
        owe,
        status,
      };
    })
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey, undefined, { numeric: true }));

  const col = (i: number) => rows.reduce((s, r) => s + r.lines[i].amount, 0);
  const totals = {
    lines: [0, 1, 2, 3].map(col),
    total: rows.reduce((s, r) => s + r.total, 0),
    earlier: rows.reduce((s, r) => s + r.earlier, 0),
    owe: rows.reduce((s, r) => s + r.owe, 0),
  };
  const owing = rows.filter((r) => r.owe > 0.004).length;
  const prev = shiftMonthKey(month, -1);
  const next = shiftMonthKey(month, 1);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-th-ink">Bills by room</h2>
          <p className="text-sm text-th-faint">
            {formatCurrency(totals.total)} billed for {getMonthLabel(month)} · {owing === 0 ? "everyone paid ✓" : `${formatCurrency(totals.owe)} still to collect from ${owing} tenant${owing === 1 ? "" : "s"}`}
          </p>
        </div>
        <form className="flex items-center gap-1.5" action="/dashboard">
          <Link href={`/dashboard?month=${prev}`} aria-label="Previous month" className="rounded-lg border border-th-line bg-th-surface px-2.5 py-1.5 text-sm text-th-muted hover:bg-th-raised">‹</Link>
          <input
            type="month"
            name="month"
            defaultValue={month}
            aria-label="Month"
            className="rounded-lg border border-th-line bg-th-surface px-2.5 py-1.5 text-base text-th-ink focus:border-th-accent focus:outline-none sm:text-sm"
          />
          <button type="submit" className="rounded-lg bg-th-brand px-3 py-1.5 text-sm font-medium text-th-on-brand hover:bg-th-brand-hover">Show</button>
          <Link href={`/dashboard?month=${next}`} aria-label="Next month" className="rounded-lg border border-th-line bg-th-surface px-2.5 py-1.5 text-sm text-th-muted hover:bg-th-raised">›</Link>
          {month !== thisMonth && <Link href="/dashboard" className="ml-1 text-sm text-th-accent hover:underline">This month</Link>}
        </form>
      </div>

      {/* Phones: one card per room instead of a ten-column table. */}
      <ul className="divide-y divide-th-line overflow-hidden rounded-xl border border-th-line bg-th-surface md:hidden">
        {rows.length === 0 && <li className="px-4 py-8 text-center text-sm text-th-muted">No tenants in {getMonthLabel(month)}</li>}
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={`/dashboard/tenants/${r.id}`} className="block px-4 py-3 hover:bg-th-raised">
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block font-medium text-th-ink">{r.name}</span>
                  <span className="block text-xs text-th-muted">{r.room} · due {r.due.toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: "UTC" })}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className={`tabular block font-semibold ${r.owe > 0.004 ? "text-th-ink" : "text-th-paid"}`}>{formatCurrency(r.owe > 0.004 ? r.owe : r.total)}</span>
                  <span className={`mt-1 inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
                </span>
              </span>
              <span className="mt-1.5 block text-xs text-th-muted">
                {["Rent", "Electric", "Water", "Other"].flatMap((label, i) => (r.lines[i].amount > 0 ? [`${label} ${formatCurrency(r.lines[i].amount)}${r.lines[i].unpaid <= 0.004 ? " ✓" : ""}`] : [])).join(" · ")}
                {r.earlier > 0.004 && <span className="block text-th-danger">Unpaid before: {formatCurrency(r.earlier)}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="hidden overflow-x-auto rounded-xl border border-th-line md:block">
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
              <th className="text-right px-4 py-3 text-th-muted font-medium">Unpaid before</th>
              <th className="text-right px-4 py-3 text-th-muted font-medium">To collect</th>
              <th className="text-left px-4 py-3 text-th-muted font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-th-line">
            {rows.length === 0 && (
              <tr><td colSpan={10} className="py-8 text-center text-th-faint">No tenants in {getMonthLabel(month)}</td></tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-th-raised transition-colors">
                <td className="px-4 py-3 text-th-muted whitespace-nowrap">{r.room}</td>
                <td className="px-4 py-3">
                  <Link href={`/dashboard/tenants/${r.id}`} className="font-medium text-th-ink hover:text-th-accent whitespace-nowrap">{r.name}</Link>
                  <span className="block text-xs text-th-faint whitespace-nowrap">due {r.due.toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: "UTC" })}</span>
                </td>
                {r.lines.map((l, i) => (
                  <td key={i} className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                    {l.amount > 0 ? (
                      <span className={l.unpaid <= 0.004 ? "text-th-paid" : "text-th-ink"} title={l.unpaid <= 0.004 ? "Paid" : l.unpaid < l.amount ? `${formatCurrency(l.unpaid)} not paid` : "Not paid"}>
                        {formatCurrency(l.amount)}{l.unpaid <= 0.004 && " ✓"}
                      </span>
                    ) : (
                      <span className="text-th-faint">—</span>
                    )}
                  </td>
                ))}
                <td className="px-4 py-3 text-right font-semibold text-th-ink tabular-nums whitespace-nowrap">{formatCurrency(r.total)}</td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {r.earlier > 0.004 ? (
                    <span className="text-th-danger" title={r.earlierParts.join(" · ")}>
                      {formatCurrency(r.earlier)}
                      <span className="block text-xs text-th-faint whitespace-normal">{r.earlierParts.join(" · ")}</span>
                    </span>
                  ) : (
                    <span className="text-th-faint">—</span>
                  )}
                </td>
                <td className={`px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap ${r.owe > 0.004 ? "text-th-due" : "text-th-paid"}`}>
                  {r.owe > 0.004 ? formatCurrency(r.owe) : "✓"}
                </td>
                <td className="px-4 py-3">
                  <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
                  {r.status === "late" && r.overdueDays > 0 && <span className="block text-xs text-th-danger">{r.overdueDays}d overdue</span>}
                </td>
              </tr>
            ))}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr className="border-t border-th-line bg-th-surface font-semibold text-th-ink">
                <td className="px-4 py-3" colSpan={2}>Total</td>
                {totals.lines.map((v, i) => <td key={i} className="px-4 py-3 text-right tabular-nums">{formatCurrency(v)}</td>)}
                <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(totals.total)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(totals.earlier)}</td>
                <td className="px-4 py-3 text-right tabular-nums text-th-due">{formatCurrency(totals.owe)}</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <p className="mt-2 text-xs text-th-faint">
        Amounts come from each tenant&apos;s Monthly Bill Tracker, or from their issued statements for properties on Statements &amp; billing; with the tracker, rent shows the room&apos;s rent until that month&apos;s bill is added. Green ✓ = paid. When a tenant pays, open their page and tap &quot;mark paid&quot;, or approve their payment.
      </p>
    </div>
  );
}
