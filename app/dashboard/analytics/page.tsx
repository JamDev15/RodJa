import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getMonthLabel, formatCurrency } from "@/lib/utils";
import { manilaMonth, moneyReceived, monthStart } from "@/lib/money-received";
import { shiftMonthKey } from "@/lib/due-dates";
import { AnalyticsChart, type MonthlyBillTotals } from "@/components/dashboard/analytics-chart";

const MONTHS_BACK = 6;

export default async function AnalyticsPage() {
  const session = await auth();
  const accountId = (session?.user as any)?.accountId;
  // Money received in each month (whatever month the bill was for), from
  // approved payments and bills marked paid in the Monthly Bill Tracker.
  const currentMonth = manilaMonth(new Date());

  const monthKeys = Array.from({ length: MONTHS_BACK }, (_, i) => shiftMonthKey(currentMonth, i - (MONTHS_BACK - 1)));
  const received = await moneyReceived(accountId, monthStart(monthKeys[0]), monthStart(shiftMonthKey(currentMonth, 1)));

  const byMonth = new Map<string, MonthlyBillTotals>(
    monthKeys.map((month) => [month, { month, label: getMonthLabel(month), rent: 0, electric: 0, water: 0, other: 0, total: 0 }])
  );

  for (const r of received) {
    const row = byMonth.get(r.month);
    if (!row) continue;
    row.rent += r.rent;
    row.electric += r.electric;
    row.water += r.water;
    row.other += r.other;
    row.total += r.total;
  }

  const data = monthKeys.map((m) => byMonth.get(m)!);
  const grandTotal = data.reduce((s, d) => s + d.total, 0);
  const totals = {
    rent: data.reduce((s, d) => s + d.rent, 0),
    electric: data.reduce((s, d) => s + d.electric, 0),
    water: data.reduce((s, d) => s + d.water, 0),
    other: data.reduce((s, d) => s + d.other, 0),
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-th-ink">Analytics</h1>
        <p className="text-th-muted text-sm mt-1">Money received by bill type, last {MONTHS_BACK} months (by the month you received it)</p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="rounded-xl border border-th-line bg-th-surface p-4">
          <p className="text-xs text-th-faint">Rent</p>
          <p className="text-lg font-bold text-th-ink mt-1">{formatCurrency(totals.rent)}</p>
        </div>
        <div className="rounded-xl border border-th-line bg-th-surface p-4">
          <p className="text-xs text-th-faint">Electric (Kuryente)</p>
          <p className="text-lg font-bold text-th-ink mt-1">{formatCurrency(totals.electric)}</p>
        </div>
        <div className="rounded-xl border border-th-line bg-th-surface p-4">
          <p className="text-xs text-th-faint">Water</p>
          <p className="text-lg font-bold text-th-ink mt-1">{formatCurrency(totals.water)}</p>
        </div>
        <div className="rounded-xl border border-th-line bg-th-surface p-4">
          <p className="text-xs text-th-faint">Other</p>
          <p className="text-lg font-bold text-th-ink mt-1">{formatCurrency(totals.other)}</p>
        </div>
      </div>

      {grandTotal === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-th-line py-16 text-center">
          <p className="text-th-muted font-medium">No approved payments yet in this window</p>
          <p className="text-th-faint text-sm mt-1">Once payments are approved, monthly totals will show up here.</p>
        </div>
      ) : (
        <AnalyticsChart data={data} />
      )}
    </div>
  );
}
