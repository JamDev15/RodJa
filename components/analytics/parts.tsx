import Link from "next/link";
import { Download } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import type { Entry, Kind } from "@/lib/analytics";
import { KIND_LABEL } from "@/lib/analytics";

const dateFmt = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Manila" });
const fieldClass = "h-10 rounded-lg border border-th-line bg-th-surface px-3 text-sm text-th-ink";

/** From / to month pickers (a plain GET form, so it works without JavaScript). */
export function RangeForm({ action, from, to, now, extra }: { action: string; from: string; to: string; now: string; extra?: Record<string, string> }) {
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      {extra && Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <label className="space-y-1 text-xs text-th-muted">
        <span className="block">From</span>
        <input type="month" name="from" defaultValue={from} max={now} className={fieldClass} />
      </label>
      <label className="space-y-1 text-xs text-th-muted">
        <span className="block">To</span>
        <input type="month" name="to" defaultValue={to} max={now} className={fieldClass} />
      </label>
      <button type="submit" className="h-10 rounded-lg bg-th-brand px-4 text-sm font-medium text-th-on-brand">Show</button>
      <Link href={`${action}?from=all${extra ? "&" + new URLSearchParams(extra).toString() : ""}`} className="flex h-10 items-center rounded-lg border border-th-line px-4 text-sm text-th-ink hover:bg-th-raised">All time</Link>
    </form>
  );
}

/** CSV / Excel download links for what's on screen. */
export function DownloadButtons({ kind, from, to }: { kind: Kind | "all"; from: string; to: string }) {
  const q = (format: string, view?: string) => `/api/analytics/export?${new URLSearchParams({ kind, from, to, format, ...(view ? { view } : {}) })}`;
  const btn = "inline-flex items-center gap-1.5 rounded-lg border border-th-line bg-th-surface px-3 py-2 text-sm text-th-ink hover:bg-th-raised";
  return (
    <div className="flex flex-wrap gap-2">
      <a href={q("xlsx")} className={btn}><Download className="h-4 w-4" />Excel</a>
      <a href={q("csv")} className={btn}><Download className="h-4 w-4" />CSV by month</a>
      <a href={q("csv", "payments")} className={btn}><Download className="h-4 w-4" />CSV payments</a>
    </div>
  );
}

/** Every payment received in a month (optionally one bill type). */
export function EntriesTable({ entries, kind }: { entries: Entry[]; kind: Kind | null }) {
  const rows = kind ? entries.filter((e) => Math.abs(e[kind]) > 0.004) : entries;
  if (rows.length === 0) return <p className="rounded-xl border border-dashed border-th-line py-8 text-center text-sm text-th-muted">Nothing received this month.</p>;
  const cols: Kind[] = kind ? [kind] : ["rent", "electric", "water", "other"];
  return (
    <div className="overflow-x-auto rounded-xl border border-th-line bg-th-surface">
      <table className="w-full text-sm">
        <thead className="bg-th-raised text-left text-xs text-th-muted">
          <tr>
            <th className="px-3 py-2 font-medium">Date</th>
            <th className="px-3 py-2 font-medium">Tenant</th>
            {cols.map((k) => <th key={k} className="px-3 py-2 text-right font-medium">{KIND_LABEL[k]}</th>)}
            {!kind && <th className="px-3 py-2 text-right font-medium">Total</th>}
            <th className="px-3 py-2 font-medium">Recorded as</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-th-line">
          {rows.map((e, i) => (
            <tr key={i}>
              <td className="whitespace-nowrap px-3 py-2 text-th-muted">{dateFmt.format(e.at)}</td>
              <td className="px-3 py-2"><span className="text-th-ink">{e.tenantName}</span><span className="block text-xs text-th-muted">{e.property} · Unit {e.unit}</span></td>
              {cols.map((k) => <td key={k} className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-th-ink">{e[k] ? formatCurrency(e[k]) : "—"}</td>)}
              {!kind && <td className="whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums text-th-ink">{formatCurrency(e.total)}</td>}
              <td className="px-3 py-2 text-xs capitalize text-th-muted">{e.method ?? "—"}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-th-line font-semibold text-th-ink">
          <tr>
            <td className="px-3 py-2" colSpan={2}>Total</td>
            {cols.map((k) => <td key={k} className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{formatCurrency(rows.reduce((s, e) => s + e[k], 0))}</td>)}
            {!kind && <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{formatCurrency(rows.reduce((s, e) => s + e.total, 0))}</td>}
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
