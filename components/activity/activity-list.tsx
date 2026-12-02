import { ACTION_LABEL, describeChanges, fieldLabel, type ActivityItem } from "@/lib/activity-view";

const ACTION_STYLE: Record<string, string> = {
  CREATE: "bg-th-paid-soft text-th-paid",
  UPDATE: "bg-th-raised text-th-ink",
  DELETE: "bg-th-danger-soft text-th-danger",
  RESTORE: "bg-th-brand-soft text-th-brand",
};
const fmt = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });
const val = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : typeof v === "boolean" ? (v ? "Yes" : "No") : String(v));

/** History lines: when, who, what happened, and what changed. */
export function ActivityList({ items, empty = "Nothing recorded yet." }: { items: ActivityItem[]; empty?: string }) {
  if (items.length === 0) return <p className="text-sm text-th-muted">{empty}</p>;
  return (
    <ol className="divide-y divide-th-line overflow-hidden rounded-xl border border-th-line bg-th-surface">
      {items.map((i) => (
        <li key={i.id} className="space-y-1 px-4 py-3 text-sm">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${ACTION_STYLE[i.action] ?? ""}`}>{ACTION_LABEL[i.action] ?? i.action}</span>
            <span className="font-medium text-th-ink">{i.what}</span>
            {i.label && <span className="truncate text-th-ink">“{i.label}”</span>}
            <span className="text-xs text-th-faint">· {i.area}</span>
          </div>
          <p className="text-xs text-th-muted">
            {fmt.format(new Date(i.at))} · {i.who}
            {i.actorType !== "OWNER" && i.actorType !== "SYSTEM" ? ` (${i.actorType.toLowerCase()})` : ""}
          </p>
          {i.action === "UPDATE" && i.changes.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-xs text-th-muted">
              {i.changes.slice(0, 8).map(([k, a, b]) => (
                <li key={k}><span className="text-th-ink">{fieldLabel(k)}:</span> <span className="line-through opacity-70">{val(a)}</span> → <span className="text-th-ink">{val(b)}</span></li>
              ))}
              {i.changes.length > 8 && <li>…and {i.changes.length - 8} more</li>}
            </ul>
          )}
          {i.count != null && <p className="text-xs text-th-muted">{describeChanges(i)}</p>}
        </li>
      ))}
    </ol>
  );
}
