"use client";
import { useMemo, useState } from "react";
import type { ChannelTenantOption } from "@/lib/channel-tenants";

/** Tick tenants, grouped by property, with "select all" per property and a search box. */
export function TenantPicker({ tenants, selected, onChange }: { tenants: ChannelTenantOption[]; selected: Set<string>; onChange: (next: Set<string>) => void }) {
  const [q, setQ] = useState("");
  const groups = useMemo(() => {
    const term = q.trim().toLowerCase();
    const map = new Map<string, ChannelTenantOption[]>();
    for (const t of tenants) {
      if (term && !`${t.name} ${t.room} ${t.propertyName}`.toLowerCase().includes(term)) continue;
      map.set(t.propertyName, [...(map.get(t.propertyName) ?? []), t]);
    }
    return [...map.entries()];
  }, [tenants, q]);

  const toggle = (id: string) => {
    const n = new Set(selected);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    onChange(n);
  };
  const setGroup = (ids: string[], on: boolean) => {
    const n = new Set(selected);
    ids.forEach((id) => (on ? n.add(id) : n.delete(id)));
    onChange(n);
  };

  if (tenants.length === 0) return <p className="text-sm text-th-muted">You have no tenants yet. Add tenants first, then add them here.</p>;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name or room…"
          aria-label="Search tenants"
          className="w-full rounded-lg border border-th-line bg-th-surface px-3 py-2 text-base text-th-ink focus:border-th-accent focus:outline-none sm:text-sm"
        />
        <span className="shrink-0 text-xs text-th-muted">{selected.size} selected</span>
      </div>
      <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
        {groups.map(([property, list]) => {
          const ids = list.map((t) => t.id);
          const all = ids.every((id) => selected.has(id));
          return (
            <fieldset key={property} className="rounded-lg border border-th-line">
              <legend className="sr-only">{property}</legend>
              <div className="flex items-center justify-between border-b border-th-line bg-th-raised px-3 py-1.5">
                <span className="text-xs font-semibold text-th-ink">{property}</span>
                <button type="button" onClick={() => setGroup(ids, !all)} className="text-xs font-medium text-th-accent hover:underline">
                  {all ? "Clear" : "Select all"}
                </button>
              </div>
              <ul className="divide-y divide-th-line">
                {list.map((t) => (
                  <li key={t.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-th-raised">
                      <input type="checkbox" checked={selected.has(t.id)} onChange={() => toggle(t.id)} />
                      <span className="min-w-0 flex-1 truncate text-th-ink">{t.name}</span>
                      <span className="shrink-0 text-xs text-th-muted">Room {t.room}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          );
        })}
        {groups.length === 0 && <p className="text-sm text-th-muted">No tenants match “{q}”.</p>}
      </div>
    </div>
  );
}
