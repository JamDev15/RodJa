"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/hooks/use-toast";

function Switch({ on, disabled, onChange, label }: { on: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${on ? "bg-th-brand" : "bg-th-faint"}`}>
      <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full transition-transform ${on ? "translate-x-5 bg-th-on-brand" : "translate-x-0 bg-white"}`} />
    </button>
  );
}

/** On/off for the two ready-made reminder schedules. */
export function BuiltInSwitches({ enabled, billRemindersEnabled }: { enabled: boolean; billRemindersEnabled: boolean }) {
  const router = useRouter();
  const [state, setState] = useState({ enabled, billRemindersEnabled });
  const [busy, setBusy] = useState(false);

  async function set(key: keyof typeof state, value: boolean) {
    setBusy(true);
    const prev = state;
    setState({ ...state, [key]: value });
    try {
      const res = await fetch("/api/reminders/config", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [key]: value }) });
      if (!res.ok) throw new Error();
      toast({ title: value ? "Turned on" : "Turned off", variant: "success" });
      router.refresh();
    } catch {
      setState(prev);
      toast({ title: "Couldn't save", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  const rows = [
    { key: "enabled" as const, title: "Rent due reminders", desc: "Before and after each tenant's due date, on the days and channels below." },
    { key: "billRemindersEnabled" as const, title: "Itemized bill reminders", desc: "Each unpaid rent, electric, water or other bill on the Monthly Bill Tracker: email 2 days before, 1 day before and on the due date, to you and the tenant." },
  ];
  return (
    <div className="divide-y divide-th-line rounded-xl border border-th-line bg-th-surface">
      {rows.map((r) => (
        <div key={r.key} className="flex items-center justify-between gap-4 p-4">
          <div>
            <p className="text-sm font-medium text-th-ink">{r.title}</p>
            <p className="text-xs text-th-muted">{r.desc}</p>
          </div>
          <Switch on={state[r.key]} disabled={busy} onChange={(v) => set(r.key, v)} label={`${state[r.key] ? "Turn off" : "Turn on"} ${r.title}`} />
        </div>
      ))}
    </div>
  );
}
