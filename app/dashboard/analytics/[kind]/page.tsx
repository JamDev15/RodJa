import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { formatCurrency, getMonthLabel } from "@/lib/utils";
import { shiftMonthKey } from "@/lib/due-dates";
import { manilaMonth } from "@/lib/money-received";
import { entriesBetween, firstMonth, isKind, isMonth, KINDS, KIND_LABEL, monthsBetween, sumOf, totalsByMonth } from "@/lib/analytics";
import { BackLink } from "@/components/back-link";
import { DownloadButtons, EntriesTable, RangeForm } from "@/components/analytics/parts";

/** One bill type (e.g. Rent): every month and what was received, with the payments behind each month. */
export default async function AnalyticsKindPage({ params, searchParams }: { params: Promise<{ kind: string }>; searchParams: Promise<{ from?: string; to?: string; month?: string }> }) {
  const { kind } = await params;
  if (!isKind(kind)) notFound();
  const session = await auth();
  const accountId = (session?.user as { accountId?: string } | undefined)?.accountId as string;
  const q = await searchParams;
  const now = manilaMonth(new Date());

  // All time by default, so every month shows.
  const start = await firstMonth(accountId);
  let to = isMonth(q.to) && q.to <= now ? q.to : now;
  let from = isMonth(q.from) ? q.from : start;
  if (from > to) [from, to] = [to, from];

  const entries = await entriesBetween(accountId, from, to);
  const months = totalsByMonth(entries, monthsBetween(from, to));
  const total = sumOf(months, kind);
  const best = months.reduce((b, m) => (m[kind] > (b?.[kind] ?? -1) ? m : b), months[0]);
  const withMoney = months.filter((m) => Math.abs(m[kind]) > 0.004);
  const avg = withMoney.length ? total / withMoney.length : 0;
  const detailMonth = isMonth(q.month) && q.month >= from && q.month <= to ? q.month : null;
  const keep = (extra: Record<string, string>) => `?${new URLSearchParams({ from, to, ...extra })}`;
  const label = KIND_LABEL[kind];

  return (
    <div className="space-y-6 max-w-4xl">
      <BackLink href="/dashboard/analytics" label="Analytics" />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-th-ink">{label}</h1>
          <p className="mt-1 text-sm text-th-muted">
            Received each month, {from === start && to === now ? "all time" : `${getMonthLabel(from)} – ${getMonthLabel(to)}`}
          </p>
        </div>
        <DownloadButtons kind={kind} from={from} to={to} />
      </div>

      <div className="flex flex-wrap gap-1.5 text-sm">
        {KINDS.map((k) => (
          <Link key={k} href={`/dashboard/analytics/${k}${keep({})}`} className={`rounded-full border px-3 py-1 ${k === kind ? "border-th-accent bg-th-brand-soft text-th-ink" : "border-th-line text-th-muted hover:text-th-ink"}`}>
            {KIND_LABEL[k]}
          </Link>
        ))}
      </div>

      <RangeForm action={`/dashboard/analytics/${kind}`} from={from} to={to} now={now} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-th-line bg-th-brand-soft p-4">
          <p className="text-xs text-th-faint">Total {label.toLowerCase()} received</p>
          <p className="mt-1 text-2xl font-bold text-th-ink">{formatCurrency(total)}</p>
        </div>
        <div className="rounded-xl border border-th-line bg-th-surface p-4">
          <p className="text-xs text-th-faint">Average per month (months with payments)</p>
          <p className="mt-1 text-lg font-bold text-th-ink">{formatCurrency(avg)}</p>
        </div>
        <div className="rounded-xl border border-th-line bg-th-surface p-4">
          <p className="text-xs text-th-faint">Best month</p>
          <p className="mt-1 text-lg font-bold text-th-ink">{best && best[kind] > 0 ? `${best.label} · ${formatCurrency(best[kind])}` : "—"}</p>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-th-line bg-th-surface">
        <table className="w-full text-sm">
          <thead className="bg-th-raised text-left text-xs text-th-muted">
            <tr>
              <th className="px-4 py-2 font-medium">Month</th>
              <th className="px-4 py-2 text-right font-medium">{label}</th>
              <th className="hidden px-4 py-2 text-right font-medium sm:table-cell">Payments</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-th-line">
            {[...months].reverse().map((m) => {
              const count = entries.filter((e) => e.month === m.month && Math.abs(e[kind]) > 0.004).length;
              return (
                <tr key={m.month} className={m.month === detailMonth ? "bg-th-brand-soft" : ""}>
                  <td className="px-4 py-2 text-th-ink">{m.label}</td>
                  <td className="px-4 py-2 text-right font-medium tabular-nums text-th-ink">{formatCurrency(m[kind])}</td>
                  <td className="hidden px-4 py-2 text-right text-th-muted sm:table-cell">{count}</td>
                  <td className="px-4 py-2 text-right">
                    {count > 0 && <Link href={`${keep({ month: m.month })}#details`} className="text-xs text-th-accent hover:underline">Details</Link>}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-t border-th-line font-semibold text-th-ink">
            <tr>
              <td className="px-4 py-2">Total</td>
              <td className="px-4 py-2 text-right tabular-nums">{formatCurrency(total)}</td>
              <td className="hidden px-4 py-2 text-right sm:table-cell">{entries.filter((e) => Math.abs(e[kind]) > 0.004).length}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      {detailMonth && (
        <section id="details" className="space-y-3 scroll-mt-20">
          <h2 className="text-lg font-semibold text-th-ink">{label} received in {getMonthLabel(detailMonth)}</h2>
          <EntriesTable entries={entries.filter((e) => e.month === detailMonth)} kind={kind} />
        </section>
      )}
    </div>
  );
}
