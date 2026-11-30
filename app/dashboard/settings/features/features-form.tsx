"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { toast } from "@/hooks/use-toast";

export interface FeatureRow {
  key: string;
  label: string;
  summary: string;
  offNote?: string;
  enabled: boolean;
}

export function FeaturesForm({ rows, canEdit }: { rows: FeatureRow[]; canEdit: boolean }) {
  const router = useRouter();
  const [state, setState] = useState(() => Object.fromEntries(rows.map((r) => [r.key, r.enabled])));
  const [saving, setSaving] = useState<string | null>(null);

  async function toggle(row: FeatureRow, next: boolean) {
    setSaving(row.key);
    setState((s) => ({ ...s, [row.key]: next }));
    try {
      const res = await fetch("/api/account/features", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feature: row.key, enabled: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Couldn't save");
      toast({ title: `${row.label} ${next ? "turned on" : "turned off"}`, variant: "success" });
      router.refresh();
    } catch (err) {
      setState((s) => ({ ...s, [row.key]: !next }));
      toast({ title: err instanceof Error ? err.message : "Couldn't save", variant: "destructive" });
    } finally {
      setSaving(null);
    }
  }

  return (
    <ul className="divide-y divide-th-line rounded-xl border border-th-line bg-th-surface">
      {rows.map((r) => (
        <li key={r.key} className="flex items-start justify-between gap-4 p-4">
          <div className="min-w-0">
            <p className="font-medium text-th-ink">{r.label}</p>
            <p className="text-sm text-th-muted">{r.summary}</p>
            {!state[r.key] && r.offNote && <p className="mt-1 text-xs text-th-faint">{r.offNote}</p>}
          </div>
          <ToggleSwitch
            checked={!!state[r.key]}
            onChange={(next) => toggle(r, next)}
            disabled={!canEdit || saving === r.key}
            label={`${r.label} ${state[r.key] ? "on" : "off"}`}
            className="mt-1"
          />
        </li>
      ))}
    </ul>
  );
}
