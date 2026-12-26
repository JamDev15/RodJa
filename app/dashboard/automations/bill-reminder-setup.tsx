"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";

const BILLS = [
  { key: "rent", label: "Rent" },
  { key: "electric", label: "Electricity" },
  { key: "water", label: "Water" },
] as const;
const CHANNELS = [
  { key: "email", label: "Email" },
  { key: "sms", label: "SMS" },
  { key: "in_app", label: "Tenant portal + room channel" },
] as const;

/** One-step reminders for rent, electricity and water: before, on, and after the due date. */
export function BillReminderSetup({ smsConfigured, builtInOn }: { smsConfigured: boolean; builtInOn: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [bills, setBills] = useState<string[]>(["rent", "electric", "water"]);
  const [daysBefore, setDaysBefore] = useState("3");
  const [onDue, setOnDue] = useState(true);
  const [overdue, setOverdue] = useState(true);
  const [daysAfter, setDaysAfter] = useState("3");
  const [channels, setChannels] = useState<string[]>(["email", "in_app"]);
  const [alsoOwner, setAlsoOwner] = useState(false);
  const [turnOff, setTurnOff] = useState(true);
  const [saving, setSaving] = useState(false);
  const flip = (list: string[], set: (v: string[]) => void, k: string) => set(list.includes(k) ? list.filter((x) => x !== k) : [...list, k]);

  async function save() {
    setSaving(true);
    try {
      const res = await fetch("/api/automations/bill-reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bills, daysBefore: Number(daysBefore || 0), onDue, daysAfter: overdue ? Number(daysAfter || 0) : 0,
          channels, alsoOwner, tenantIds: null, turnOffBuiltIn: builtInOn && turnOff,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Couldn't save");
      toast({ title: `${data.saved.length} reminder${data.saved.length === 1 ? "" : "s"} set up`, description: "You can edit each one below, e.g. to pick specific tenants.", variant: "success" });
      setOpen(false);
      router.refresh();
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Couldn't save", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  const chip = (on: boolean) => `rounded-lg border px-3 py-2 text-sm ${on ? "border-th-accent bg-th-brand-soft text-th-ink" : "border-th-line bg-th-surface text-th-muted hover:text-th-ink"}`;
  const n = Number(daysBefore || 0);
  const shift = (days: number) => new Date(Date.UTC(2026, 11, 2 + days)).toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: "UTC" });

  return (
    <section className="rounded-xl border border-th-accent/30 bg-th-brand-soft/50 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex gap-3">
          <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-th-accent" />
          <div>
            <h2 className="font-semibold text-th-ink">Bill reminders</h2>
            <p className="text-sm text-th-muted">
              Remind tenants about rent, electricity and water before the due date, on the day, and every few days after until they pay. Their due date comes from each tenant&apos;s
              due day (moved in Nov 2, due every 2nd: reminders on Nov 29 and Dec 2).
            </p>
          </div>
        </div>
        {!open && <Button onClick={() => setOpen(true)}>Set up</Button>}
      </div>

      {open && (
        <div className="mt-4 space-y-4">
          <div className="space-y-2">
            <Label>Which bills</Label>
            <p className="text-xs text-th-muted">Saving replaces the previous quick-setup schedule for these bills. Older rules are switched off, not deleted. Manually created rules with different names stay unchanged.</p>
            <div className="flex flex-wrap gap-2">
              {BILLS.map((b) => <button key={b.key} type="button" className={chip(bills.includes(b.key))} onClick={() => flip(bills, setBills, b.key)}>{b.label}</button>)}
            </div>
            {(bills.includes("electric") || bills.includes("water")) && (
              <p className="text-xs text-th-faint">Electricity and water reminders go out when that month&apos;s bill is on the tenant&apos;s Monthly Bill Tracker.</p>
            )}
          </div>

          <div className="space-y-2">
            <Label>When</Label>
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="flex items-center gap-2 rounded-lg border border-th-line bg-th-surface px-3 py-2 text-sm text-th-ink">
                <Input aria-label="Days before the due date" type="number" min={0} max={30} value={daysBefore} onChange={(e) => setDaysBefore(e.target.value)} className="h-8 w-16" />
                days before
              </label>
              <label className="flex items-center gap-2 rounded-lg border border-th-line bg-th-surface px-3 py-2 text-sm text-th-ink">
                <input type="checkbox" checked={onDue} onChange={(e) => setOnDue(e.target.checked)} /> On the due date
              </label>
              <label className="flex items-center gap-2 rounded-lg border border-th-line bg-th-surface px-3 py-2 text-sm text-th-ink">
                <input type="checkbox" checked={overdue} onChange={(e) => setOverdue(e.target.checked)} />
                Every
                <Input aria-label="Repeat every this many days after the due date" type="number" min={1} max={60} value={daysAfter} disabled={!overdue} onChange={(e) => setDaysAfter(e.target.value)} className="h-8 w-16" />
                days after, until paid
              </label>
            </div>
            <p className="text-xs text-th-faint">
              Example, due Dec 2: {[n > 0 ? shift(-n) : null, onDue ? "Dec 2" : null, overdue && Number(daysAfter) > 0 ? `then ${shift(Number(daysAfter))}, ${shift(2 * Number(daysAfter))}, ${shift(3 * Number(daysAfter))}… while still unpaid` : null].filter(Boolean).join(", ") || "nothing"}.
              Reminders stop as soon as the bill is paid. If it&apos;s still unpaid when next month&apos;s bill comes, next month&apos;s reminders list it too (&quot;Still unpaid from before…&quot;) with the total.
            </p>
          </div>

          <div className="space-y-2">
            <Label>Send by</Label>
            <div className="flex flex-wrap gap-2">
              {CHANNELS.map((c) => (
                <button key={c.key} type="button" className={chip(channels.includes(c.key))} onClick={() => flip(channels, setChannels, c.key)}>
                  {c.label}{c.key === "sms" && !smsConfigured ? " (not set up)" : ""}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm text-th-ink"><input type="checkbox" checked={alsoOwner} onChange={(e) => setAlsoOwner(e.target.checked)} /> Also notify me</label>
          </div>

          {builtInOn && (
            <label className="flex items-start gap-2 rounded-lg border border-th-line bg-th-surface p-3 text-sm text-th-ink">
              <input type="checkbox" className="mt-0.5" checked={turnOff} onChange={(e) => setTurnOff(e.target.checked)} />
              <span>Turn off the built-in reminders so tenants don&apos;t get the same reminder twice <span className="block text-xs text-th-muted">You can turn them back on in the “Built-in schedules” tab.</span></span>
            </label>
          )}

          <div className="flex gap-2">
            <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save reminders"}</Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </div>
      )}
    </section>
  );
}

