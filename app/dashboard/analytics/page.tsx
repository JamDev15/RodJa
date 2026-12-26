import Link from "next/link";
import { auth } from "@/lib/auth";
import { formatCurrency, getMonthLabel } from "@/lib/utils";
import { shiftMonthKey } from "@/lib/due-dates";
import { manilaMonth } from "@/lib/money-received";
import { entriesBetween, firstMonth, isMonth, KINDS, KIND_LABEL, monthsBetween, sumOf, totalsByMonth } from "@/lib/analytics";
import { AnalyticsChart } from "@/components/dashboard/analytics-chart";
import { DownloadButtons, EntriesTable, RangeForm } from "@/components/analytics/parts";
import { MonthlyReportCard } from "@/components/analytics/monthly-report-card";
import { prisma } from "@/lib/prisma";

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; month?: string }> }) {
  const session = await auth();
  const accountId = (session?.user as { accountId?: string } | undefined)?.accountId as string;
  const q = await searchParams;
  const now = manilaMonth(new Date());
  const ownerEmail = (await prisma.account.findUnique({ where: { id: accountId }, select: { email: true } }))?.email ?? "your email";

  // The months shown: chosen range, "All time", or the last 6 months.
  const start = await firstMonth(accountId);
  let to = isMonth(q.to) && q.to <= now ? q.to : now;
  let from = q.from === "all" ? start : isMonth(q.from) ? q.from : shiftMonthKey(to, -5);
  if (from > to) [from, to] = [to, from];

  // All-time totals and the chosen range both come from one read.
  const allEntries = await entriesBetween(accountId, start < from ? start : from, now);
  const allTime = totalsByMonth(allEntries, monthsBetween(start < from ? start : from, now));
  const entries = allEntries.filter((e) => e.month >= from && e.month <= to);
  const months = totalsByMonth(entries, monthsBetween(from, to));
  const rangeTotal = sumOf(months, "total");

  const detailMonth = isMonth(q.month) && q.month >= from && q.month <= to ? q.month : to;
  const detail = entries.filter((e) => e.month === detailMonth);
  const keep = (extra: Record<string, string>) => `?${new URLSearchParams({ from: q.from === "all" ? "all" : from, to, ...extra })}`;
  const rangeLabel = from === to ? getMonthLabel(from) : `${getMonthLabel(from)} – ${getMonthLabel(to)}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-th-ink">Income overview</h1>
          <p className="mt-1 text-sm text-th-muted">Money received by bill type, counted in the month you received it · {rangeLabel}</p>
        </div>
        <DownloadButtons kind="all" from={from} to={to} />
      </div>

      <MonthlyReportCard defaultMonth={shiftMonthKey(now, -1)} email={ownerEmail} />

      <RangeForm action="/dashboard/analytics" from={from} to={to} now={now} />

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        {KINDS.map((k) => (
          <Link key={k} href={`/dashboard/analytics/${k}`} className="group rounded-xl border border-th-line bg-th-surface p-4 hover:border-th-accent">
            <p className="text-xs text-th-faint">{KIND_LABEL[k]}</p>
            <p className="mt-1 text-lg font-bold text-th-ink">{formatCurrency(sumOf(months, k))}</p>
            <p className="mt-1 text-xs text-th-muted">All time {formatCurrency(sumOf(allTime, k))}</p>
            <p className="mt-2 text-xs text-th-accent group-hover:underline">See every month →</p>
          </Link>
        ))}
        <div className="col-span-2 rounded-xl border border-th-line bg-th-brand-soft p-4 sm:col-span-1">
          <p className="text-xs text-th-faint">Total</p>
          <p className="mt-1 text-lg font-bold text-th-ink">{formatCurrency(rangeTotal)}</p>
          <p className="mt-1 text-xs text-th-muted">All time {formatCurrency(sumOf(allTime, "total"))}</p>
        </div>
      </div>

      {rangeTotal === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-th-line py-16 text-center">
          <p className="font-medium text-th-muted">Nothing received in these months</p>
          <p className="mt-1 text-sm text-th-faint">Approved payments and bills marked paid show up here.</p>
        </div>
      ) : (
        <AnalyticsChart data={months} />
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-lg font-semibold text-th-ink">Details for {getMonthLabel(detailMonth)}</h2>
          <form action="/dashboard/analytics" className="flex items-end gap-2">
            <input type="hidden" name="from" value={q.from === "all" ? "all" : from} />
            <input type="hidden" name="to" value={to} />
            <label className="space-y-1 text-xs text-th-muted">
              <span className="block">Month</span>
              <select name="month" defaultValue={detailMonth} className="h-10 rounded-lg border border-th-line bg-th-surface px-3 text-sm text-th-ink">
                {[...months].reverse().map((m) => <option key={m.month} value={m.month}>{m.label} — {formatCurrency(m.total)}</option>)}
              </select>
            </label>
            <button type="submit" className="h-10 rounded-lg border border-th-line px-4 text-sm text-th-ink hover:bg-th-raised">View</button>
          </form>
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {[...months].reverse().map((m) => (
            <Link key={m.month} href={keep({ month: m.month })} className={`rounded-full border px-2.5 py-1 ${m.month === detailMonth ? "border-th-accent bg-th-brand-soft text-th-ink" : "border-th-line text-th-muted hover:text-th-ink"}`}>
              {m.label.replace(/ \d{4}$/, "")} {formatCurrency(m.total)}
            </Link>
          ))}
        </div>
        <EntriesTable entries={detail} kind={null} />
      </section>
    </div>
  );
}

