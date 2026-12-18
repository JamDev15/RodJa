"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { Upload, CheckCircle } from "lucide-react";
import { formatCurrency, getCurrentMonth, getMonthLabel } from "@/lib/utils";
import { PaymentMethodsList } from "@/components/payments/payment-methods-list";
import type { PaymentMethodView } from "@/lib/payment-methods";

interface PaymentInfo {
  rentAmount: number;
  state?: "owed" | "waiting" | "upcoming" | "paid";
  bills?: { ledgerId: string; month: string; items: { kind: string; label: string; amount: number; waiting: boolean }[]; paid: { label: string; amount: number }[]; total: number; dueDate: string; invoiceUrl: string | null }[];
  canSubmit?: boolean;
  currentPayment: { id: string; status: string; month: string } | null;
  account: { gcashNumber: string | null; mayaNumber: string | null; bankDetails: string | null };
  methods?: PaymentMethodView[];
  recent?: { id: string; month: string; amount: number; status: string; method: string | null; createdAt: string; rejectedReason: string | null }[];
}

export function TenantPayForm() {
  const [info, setInfo] = useState<PaymentInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [method, setMethod] = useState("gcash");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [payAnyway, setPayAnyway] = useState(false);
  // Bills the tenant unticked; everything not already waiting is ticked at first.
  const [skipped, setSkipped] = useState<string[]>([]);
  const items = (info?.bills ?? []).flatMap((b) => b.items.map((i) => ({ ...i, key: `${b.ledgerId}:${i.kind}` })));
  const allWaiting = items.length > 0 && items.every((i) => i.waiting);
  const paying = items.filter((i) => (allWaiting || !i.waiting) && !skipped.includes(i.key));
  const payTotal = items.length ? paying.reduce((s, i) => s + i.amount, 0) : info?.rentAmount ?? 0;
  const toggle = (key: string, on: boolean) => setSkipped((s) => (on ? s.filter((k) => k !== key) : [...s, key]));

  useEffect(() => {
    fetch("/api/tenant/payment-info").then(r => r.json()).then(setInfo);
  }, [submitted]);

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    const reader = new FileReader();
    reader.onload = (ev) => setPreview(ev.target?.result as string);
    reader.readAsDataURL(f);
  }

  async function handleSubmit(e: { preventDefault(): void }) {
    e.preventDefault();
    if (!file) { toast({ title: "Please upload a proof image", variant: "destructive" }); return; }
    setLoading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("method", method);
      formData.append("month", getCurrentMonth());
      for (const key of new Set(paying.map((i) => i.key))) formData.append("bill", key);
      const res = await fetch("/api/tenant/pay", { method: "POST", body: formData });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Error submitting payment");
      setSubmitted(true);
      toast({ title: "Payment submitted!", description: "Your landlord will verify it shortly.", variant: "success" });
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Error submitting payment", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  if (submitted) {
    return (
      <div className="flex flex-col items-center justify-center py-16 space-y-3">
        <CheckCircle className="h-16 w-16 text-th-paid" />
        <h2 className="text-xl font-bold text-th-ink">Payment Submitted!</h2>
        <p className="text-th-muted text-center text-sm">Your landlord will review and approve your payment shortly.</p>
        <Button variant="outline" onClick={() => { setSubmitted(false); setFile(null); setPreview(null); }}>Submit another payment</Button>
        <div className="w-full pt-4"><PaymentHistory info={info} /></div>
      </div>
    );
  }

  // Nothing owed (all paid) or a payment already waiting: no upload form,
  // unless the tenant chooses to send another payment (e.g. paying ahead).
  const hasBillToPay = !!info?.canSubmit;
  if (info && (info.state === "upcoming" || (info.state !== "owed" && (!payAnyway || !hasBillToPay)))) {
    const noBalance = info.state !== "waiting";
    return (
      <div className="space-y-5">
        <div className="flex flex-col items-center rounded-xl border border-th-line bg-th-surface px-5 py-10 text-center">
          <CheckCircle className={`h-14 w-14 ${noBalance ? "text-th-paid" : "text-th-due"}`} />
          <h1 className="mt-3 text-xl font-bold text-th-ink">{info.state === "paid" ? "You’re all paid up" : noBalance ? "Nothing to pay right now" : "Payment waiting for approval"}</h1>
          <p className="mt-1 max-w-sm text-sm text-th-muted">
            {noBalance
              ? "Your rent bill will appear here three days before its due date."
              : "Your landlord is checking your payment. You'll see it on your Home page once it's approved."}
          </p>
          {hasBillToPay && (
            <button type="button" onClick={() => setPayAnyway(true)} className="mt-4 text-xs text-th-accent underline">
              Send another payment
            </button>
          )}
        </div>
        <PaymentHistory info={info} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-th-ink">Upload Payment Proof</h1>
        <p className="text-th-muted text-sm">Take a screenshot of your payment and upload it here</p>
      </div>

      {/* Amount */}
      {info && (info.rentAmount > 0 || !!info.bills?.length) && (
        <div className="rounded-xl border border-th-line bg-th-surface p-4 text-center">
          <p className="text-xs text-th-faint mb-1">Amount to Pay</p>
          <p className="text-3xl font-bold text-th-ink">{formatCurrency(payTotal)}</p>
          {info.bills && info.bills.length > 0 && (
            <div className="mt-3 space-y-2 text-left">
              {info.bills.map((b) => (
                <div key={b.month} className="rounded-lg bg-th-raised p-3 text-sm">
                  <p className="mb-1 flex justify-between font-medium text-th-ink"><span>{b.month}</span><span className="text-xs font-normal text-th-muted">Due {new Date(b.dueDate).toLocaleDateString("en-PH", { month: "short", day: "numeric" })}</span></p>
                  {b.items.map((i) => {
                    const key = `${b.ledgerId}:${i.kind}`;
                    return i.waiting && !allWaiting ? (
                      <p key={i.label} className="flex justify-between gap-2 py-1 text-th-muted"><span>{i.label} <span className="text-xs text-th-due">waiting for approval</span></span><span className="tabular-nums">{formatCurrency(i.amount)}</span></p>
                    ) : (
                      <label key={i.label} className="flex items-center gap-2 py-1 text-th-ink">
                        <input type="checkbox" className="h-4 w-4" checked={!skipped.includes(key)} onChange={(e) => toggle(key, e.target.checked)} />
                        <span className="flex-1">{i.label}</span><span className="tabular-nums">{formatCurrency(i.amount)}</span>
                      </label>
                    );
                  })}
                  {b.paid.map((i) => (
                    <p key={`paid-${i.label}`} className="flex justify-between py-1 text-th-faint"><span>{i.label} <span className="text-xs text-th-paid">✓ Paid</span></span><span className="tabular-nums">{formatCurrency(i.amount)}</span></p>
                  ))}
                  {b.invoiceUrl && <a href={b.invoiceUrl} className="mt-1 inline-block text-xs text-th-accent hover:underline">View invoice</a>}
                </div>
              ))}
              {items.length > 1 && <p className="text-xs text-th-muted">Tick only the bills this payment is for. You can pay the others separately.</p>}
            </div>
          )}
        </div>
      )}

      {/* Payment Details */}
      {info && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-th-muted uppercase tracking-wide">Send to</p>
          <PaymentMethodsList methods={info.methods ?? []} />
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label>Payment Method</Label>
          <Select value={method} onValueChange={setMethod}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="gcash">GCash</SelectItem>
              <SelectItem value="maya">Maya</SelectItem>
              <SelectItem value="bank">Bank Transfer</SelectItem>
              <SelectItem value="cash">Cash</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label>Payment Screenshot *</Label>
          <label className="flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-th-line p-8 cursor-pointer hover:border-th-accent/50 transition-colors">
            {preview ? (
              <img src={preview} alt="Preview" className="max-h-48 rounded-lg object-contain" />
            ) : (
              <>
                <Upload className="h-8 w-8 text-th-faint" />
                <span className="text-sm text-th-muted">Tap to upload screenshot</span>
              </>
            )}
            <input type="file" accept="image/*" onChange={handleFile} className="sr-only" capture="environment" />
          </label>
        </div>

        <Button type="submit" className="w-full" disabled={loading || !file || !hasBillToPay || (items.length > 0 && paying.length === 0)}>
          {loading ? "Submitting..." : "Submit Payment Proof"}
        </Button>
      </form>

      <PaymentHistory info={info} />
    </div>
  );
}

const STATUS_LABEL: Record<string, { text: string; cls: string }> = {
  submitted: { text: "Waiting for approval", cls: "bg-th-due-soft text-th-due" },
  approved: { text: "Approved", cls: "bg-th-paid-soft text-th-paid" },
  rejected: { text: "Not accepted", cls: "bg-th-danger-soft text-th-danger" },
  late: { text: "Late", cls: "bg-th-danger-soft text-th-danger" },
  pending: { text: "Not paid yet", cls: "bg-th-raised text-th-muted" },
  waived: { text: "Waived", cls: "bg-th-raised text-th-muted" },
};

/** The tenant's own payments, so they can see what they sent and its status. */
function PaymentHistory({ info }: { info: PaymentInfo | null }) {
  const rows = info?.recent ?? [];
  if (rows.length === 0) return null;
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-th-ink">Your payments</h2>
      <ul className="divide-y divide-th-line overflow-hidden rounded-xl border border-th-line bg-th-surface">
        {rows.map((p) => {
          const s = STATUS_LABEL[p.status] ?? { text: p.status, cls: "bg-th-raised text-th-muted" };
          return (
            <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span className="min-w-0">
                <span className="block font-medium text-th-ink">{formatCurrency(p.amount)} · {getMonthLabel(p.month)}</span>
                <span className="block text-xs text-th-muted">
                  {p.status === "pending" || p.status === "late" ? "Nothing sent yet" : `Sent ${new Date(p.createdAt).toLocaleDateString("en-PH", { month: "short", day: "numeric" })}`}{p.method ? ` · ${({ gcash: "GCash", maya: "Maya", bank: "Bank", cash: "Cash" } as Record<string, string>)[p.method] ?? p.method}` : ""}
                  {p.status === "rejected" && p.rejectedReason ? ` · ${p.rejectedReason}` : ""}
                </span>
              </span>
              <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${s.cls}`}>{s.text}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
