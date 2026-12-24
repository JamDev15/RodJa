"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { formatCurrency, formatDate } from "@/lib/utils";
import type { CustomPlanState } from "@/lib/custom-plan";

const EMPTY = { price: "", setupFee: "", maxTenants: "", monthlyTexts: "", note: "", updateOpenBill: true };
const text = (n: number | null | undefined) => (n == null ? "" : String(n));
const whole = (s: string) => (s.trim() === "" ? null : Number(s));

/** Platform admin: give one landlord their own monthly price, limits and one-time setup fee. */
export function CustomPlanDialog({ accountId, accountName }: { accountId: string; accountName: string }) {
  const url = `/api/admin/accounts/${accountId}/custom-plan`;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<CustomPlanState | null>(null);
  const [form, setForm] = useState(EMPTY);
  const set = (patch: Partial<typeof EMPTY>) => setForm((f) => ({ ...f, ...patch }));

  async function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) return;
    setState(null);
    setError(null);
    try {
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      const s = data as CustomPlanState;
      setState(s);
      setForm({
        price: text(s.custom?.price), setupFee: s.openBill?.setupFee ? String(s.openBill.setupFee) : "",
        maxTenants: text(s.custom?.maxTenants), monthlyTexts: text(s.custom?.monthlyTexts), note: s.custom?.note ?? "", updateOpenBill: true,
      });
    } catch {
      setError("Couldn't load this account's plan. Close this and try again.");
    }
  }

  async function send(method: "PUT" | "DELETE", done: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: method === "PUT"
          ? JSON.stringify({ price: Number(form.price), setupFee: Number(form.setupFee || 0), maxTenants: whole(form.maxTenants), monthlyTexts: whole(form.monthlyTexts), note: form.note, updateOpenBill: form.updateOpenBill })
          : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Couldn't save. Try again.");
      toast({ title: done, variant: "success" });
      setOpen(false);
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const bill = state?.openBill;
  const price = Number(form.price) || 0;
  const fee = Number(form.setupFee) || 0;
  const monthlyNow = bill && !form.updateOpenBill ? bill.monthly : price;
  const blocked = state?.lifetimeAccess
    ? "This account has lifetime access, so it's never billed. Revoke that first."
    : state?.paymentWaiting ? "They've sent a payment that's waiting for review. Approve or reject it in Billing first." : null;
  const field = (key: "price" | "setupFee" | "maxTenants" | "monthlyTexts", label: string, placeholder: string, step: string) => (
    <div className="space-y-1">
      <Label htmlFor={`${key}-${accountId}`}>{label}</Label>
      <Input id={`${key}-${accountId}`} type="number" min={0} step={step} inputMode={step === "1" ? "numeric" : "decimal"} placeholder={placeholder} value={form[key]} onChange={(e) => set({ [key]: e.target.value })} />
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild><Button size="sm" variant="outline">Custom plan</Button></DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="pr-6">Custom plan for {accountName}</DialogTitle>
          <DialogDescription>Their own monthly price. Nobody else&apos;s bill changes, and they keep every feature.</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="rounded-lg bg-th-danger-soft p-3 text-sm text-th-danger">{error}</p>}
        {!state ? !error && <p className="py-6 text-sm text-th-muted">Loading their plan...</p> : blocked ? <p className="rounded-lg bg-th-due-soft p-3 text-sm text-th-due">{blocked}</p> : (
          <div className="space-y-4">
            <p className="text-sm text-th-muted">
              Now: <span className="font-medium text-th-ink">{state.plan.name}, {formatCurrency(state.plan.price)}/month</span> with {state.tenants} active tenant{state.tenants === 1 ? "" : "s"}
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {field("price", "Monthly price (₱)", "e.g. 5000", "0.01")}
              {field("setupFee", "One-time setup fee (₱)", "None", "0.01")}
              {field("maxTenants", "Tenant limit", "No limit", "1")}
              {field("monthlyTexts", "Texts agreed a month", "Not set", "1")}
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor={`note-${accountId}`}>Private note (only you see this)</Label>
                <textarea id={`note-${accountId}`} rows={3} maxLength={1000} value={form.note} onChange={(e) => set({ note: e.target.value })} placeholder="What you agreed" className="w-full rounded-lg border border-th-line bg-th-surface px-3 py-2 text-sm text-th-ink placeholder:text-th-faint" />
              </div>
              {bill && (
                <label className="flex items-start gap-2 text-sm text-th-ink sm:col-span-2">
                  <input type="checkbox" className="mt-0.5" checked={form.updateOpenBill} onChange={(e) => set({ updateOpenBill: e.target.checked })} />
                  Use the new price on their unpaid bill too ({formatCurrency(bill.amount)}, due {formatDate(bill.dueDate)})
                </label>
              )}
            </div>
            {price > 0 && (
              <p className="rounded-lg bg-th-brand-soft p-3 text-sm text-th-ink">
                Next bill: <span className="font-semibold">{formatCurrency(monthlyNow + fee)}</span>
                {fee > 0 ? ` (${formatCurrency(monthlyNow)} monthly + ${formatCurrency(fee)} setup)` : ""}. After that: {formatCurrency(price)}/month.
              </p>
            )}
            <p className="text-xs text-th-faint">Texts are recorded here but not limited by the app yet.</p>
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          {state?.custom && !blocked && <Button type="button" variant="destructive" className="mr-auto" disabled={busy} onClick={() => send("DELETE", `${accountName} is back on a normal plan`)}>End custom plan</Button>}
          <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>
          {state && !blocked && <Button type="button" disabled={busy || price <= 0} onClick={() => send("PUT", `Custom plan saved for ${accountName}`)}>{busy ? "Saving..." : "Save custom plan"}</Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
