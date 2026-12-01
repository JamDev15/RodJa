import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import { currentActor } from "@/lib/collections/actor";
import { ACTIONS, ACTION_LABEL, AREAS, PAGE_SIZE, listActivity, type ActivityFilter } from "@/lib/activity-view";
import { ActivityList } from "@/components/activity/activity-list";

const inputClass = "rounded-lg border border-th-line bg-th-surface px-3 py-2 text-sm text-th-ink focus:border-th-accent focus:outline-none";

export default async function ActivityPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await currentActor();
  if (!actor || actor.kind !== "ADMIN") redirect("/login");
  const sp = await searchParams;
  const f: ActivityFilter = { from: sp.from, to: sp.to, area: sp.area, action: sp.action, who: sp.who, q: sp.q };
  const page = Math.max(1, Number(sp.page) || 1);
  const { items, total } = await listActivity(actor.accountId, f, page);
  const qs = (extra: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...f, ...extra })) if (v !== undefined && v !== "") p.set(k, String(v));
    return p.toString();
  };
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="max-w-4xl space-y-5">
      <div className="flex items-center gap-3">
        <Link href="/dashboard/settings" className="text-th-muted hover:text-th-ink" aria-label="Back to settings"><ArrowLeft className="h-5 w-5" /></Link>
        <div>
          <h1 className="text-2xl font-bold text-th-ink">Activity history</h1>
          <p className="text-sm text-th-muted">Everything added, changed or removed in your account, and who did it.</p>
        </div>
      </div>

      <form className="flex flex-wrap items-end gap-2 rounded-xl border border-th-line bg-th-surface p-3" method="get">
        <label className="text-xs text-th-muted">From<br /><input type="date" name="from" defaultValue={f.from} className={inputClass} /></label>
        <label className="text-xs text-th-muted">To<br /><input type="date" name="to" defaultValue={f.to} className={inputClass} /></label>
        <label className="text-xs text-th-muted">Area<br />
          <select name="area" defaultValue={f.area ?? ""} className={inputClass}><option value="">All</option>{AREAS.map((a) => <option key={a}>{a}</option>)}</select>
        </label>
        <label className="text-xs text-th-muted">Action<br />
          <select name="action" defaultValue={f.action ?? ""} className={inputClass}><option value="">All</option>{ACTIONS.map((a) => <option key={a} value={a}>{ACTION_LABEL[a]}</option>)}</select>
        </label>
        <label className="text-xs text-th-muted">By<br />
          <select name="who" defaultValue={f.who ?? ""} className={inputClass}>
            <option value="">Anyone</option><option value="OWNER">Owner</option><option value="STAFF">Staff</option><option value="TENANT">Tenants</option><option value="CARETAKER">Caretakers</option><option value="SYSTEM">Automatic</option>
          </select>
        </label>
        <label className="min-w-40 flex-1 text-xs text-th-muted">Search<br /><input name="q" defaultValue={f.q} placeholder="Name, room, title…" className={`${inputClass} w-full`} /></label>
        <button className="rounded-lg bg-th-brand px-4 py-2 text-sm font-medium text-th-on-brand">Filter</button>
        <Link href="/dashboard/settings/activity" className="px-2 py-2 text-sm text-th-muted hover:text-th-ink">Clear</Link>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-th-muted">{total.toLocaleString()} entr{total === 1 ? "y" : "ies"}</p>
        <div className="flex gap-2">
          <a href={`/api/activity?${qs({ format: "xlsx" })}`} className="inline-flex items-center gap-1.5 rounded-lg border border-th-line px-3 py-1.5 text-sm text-th-ink hover:bg-th-raised"><Download className="h-4 w-4" />Excel</a>
          <a href={`/api/activity?${qs({ format: "csv" })}`} className="inline-flex items-center gap-1.5 rounded-lg border border-th-line px-3 py-1.5 text-sm text-th-ink hover:bg-th-raised"><Download className="h-4 w-4" />CSV</a>
        </div>
      </div>

      <ActivityList items={items} empty="Nothing matches these filters." />

      {pages > 1 && (
        <nav className="flex items-center justify-center gap-3 text-sm" aria-label="Pages">
          {page > 1 && <Link href={`?${qs({ page: page - 1 })}`} className="text-th-accent hover:underline">← Newer</Link>}
          <span className="text-th-muted">Page {page} of {pages}</span>
          {page < pages && <Link href={`?${qs({ page: page + 1 })}`} className="text-th-accent hover:underline">Older →</Link>}
        </nav>
      )}
      <p className="text-xs text-th-faint">Recorded from today onward. Passwords, PINs, signatures and file contents are never shown.</p>
    </div>
  );
}
