"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { parsePesos } from "@/lib/collections/money";

const input = "w-full rounded-lg border border-th-line bg-th-surface px-3 py-2 text-base text-th-ink placeholder:text-th-faint focus:border-th-accent focus:outline-none";

function newRequestId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Tenant: upload proof of a full or partial payment. */
export function PaymentProofForm({ suggestedCentavos, today, screenshotWording = false }: { suggestedCentavos: number; today: string; screenshotWording?: boolean }) {
  const router = useRouter();
  // One id per form fill: double taps and retries are recognised as the same submission.
  const [requestId, setRequestId] = useState(newRequestId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [method, setMethod] = useState("gcash");
  const [preview, setPreview] = useState<string | null>(null);
  const [thanks, setThanks] = useState<{ totalCentavos: number; paidCentavos: number; remainingCentavos: number; accepted: boolean } | null>(null);
  const suggested = useMemo(() => (suggestedCentavos > 0 ? (suggestedCentavos / 100).toFixed(2) : ""), [suggestedCentavos]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = new FormData(e.currentTarget);
    if (parsePesos(String(form.get("amount") ?? "")) == null) return setError("Enter the amount you paid, e.g. 5000 or 2,500.50");
    form.set("clientRequestId", requestId);
    setBusy(true);
    try {
      const res = await fetch("/api/tenant/billing/payments", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error ?? "Could not submit");
      if (screenshotWording) {
        const paid = parsePesos(String(form.get("amount") ?? "")) ?? 0;
        setThanks({ totalCentavos: suggestedCentavos, paidCentavos: paid, remainingCentavos: Math.max(0, suggestedCentavos - paid), accepted: data.accepted === true });
      } else {
        toast({ title: "Payment submitted", description: "It will count toward your balance once it's verified.", variant: "success" });
      }
      (e.target as HTMLFormElement).reset();
      setPreview(null);
      setRequestId(newRequestId());
      router.refresh();
    } catch {
      setError("Network error — please try again. You won't be charged twice for retrying.");
    } finally {
      setBusy(false);
    }
  }

  if (thanks) {
    const peso = (c: number) => `₱${(c / 100).toLocaleString("en-PH", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
    return (
      <div className="space-y-3 rounded-xl border border-th-paid/40 bg-th-paid-soft p-5 text-center">
        <p className="text-lg font-semibold text-th-ink">Thank you for your payment!</p>
        {thanks.remainingCentavos > 0 && (
          <dl className="mx-auto max-w-xs space-y-1 text-left text-sm">
            <div className="flex justify-between"><dt className="text-th-muted">Total amount due</dt><dd className="text-th-ink">{peso(thanks.totalCentavos)}</dd></div>
            <div className="flex justify-between"><dt className="text-th-muted">{thanks.accepted ? "Accepted payment" : "Payment sent"}</dt><dd className="text-th-ink">{peso(thanks.paidCentavos)}</dd></div>
            <div className="flex justify-between border-t border-th-line pt-1 font-semibold"><dt className="text-th-ink">Remaining balance</dt><dd className="text-th-ink">{peso(thanks.remainingCentavos)}</dd></div>
          </dl>
        )}
        <Button type="button" variant="outline" size="sm" onClick={() => setThanks(null)}>Done</Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-th-line bg-th-surface p-4">
      {screenshotWording && <p className="text-sm font-semibold text-th-ink">Upload Proof of Payment Screenshot</p>}
      <div className="grid grid-cols-2 gap-3">
        <label className="text-xs text-th-muted">
          {screenshotWording ? "Amount shown on your screenshot (₱) — check or correct it *" : "Amount paid (₱) *"}
          <input name="amount" inputMode="decimal" required defaultValue={suggested} className={input} />
        </label>
        <label className="text-xs text-th-muted">
          Date paid *
          <input name="paidOn" type="date" required defaultValue={today} max={today} className={input} />
        </label>
        <label className="text-xs text-th-muted">
          Method
          <select name="method" value={method} onChange={(e) => setMethod(e.target.value)} className={input}>
            <option value="gcash">GCash</option>
            <option value="maya">Maya</option>
            <option value="bank">Bank transfer</option>
            <option value="cash">Cash</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="text-xs text-th-muted">
          Reference no.
          <input name="referenceNumber" className={input} placeholder="From your receipt" />
        </label>
      </div>
      <p className="text-xs text-th-faint">You can pay part of the balance — it&apos;s applied to your oldest unpaid charges first.</p>
      <label className="block text-xs text-th-muted">
        {screenshotWording ? "Proof of payment screenshot" : "Screenshot or photo of the payment"} {method === "cash" ? "(optional for cash)" : "*"}
        <input
          name="proof"
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          required={method !== "cash"}
          onChange={(e) => {
            const f = e.target.files?.[0];
            setPreview(f && f.type.startsWith("image/") ? URL.createObjectURL(f) : null);
          }}
          className="mt-1 block w-full text-sm text-th-ink file:mr-3 file:rounded-lg file:border-0 file:bg-th-raised file:px-3 file:py-2 file:text-th-ink"
        />
      </label>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {preview && <img src={preview} alt="Selected proof" className="max-h-48 rounded-lg object-contain" />}
      <input name="notes" placeholder="Note for the office (optional)" className={input} />
      {error && <p className="text-sm text-th-danger" role="alert">{error}</p>}
      <Button type="submit" disabled={busy} className="w-full">{busy ? "Uploading…" : screenshotWording ? "Submit Screenshot" : "Submit payment"}</Button>
    </form>
  );
}

/** Tenant: upload a VECO electricity receipt. */
export function VecoReceiptForm({ months, defaultMonth, provider = "VECO" }: { months: { value: string; label: string }[]; defaultMonth: string; provider?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/tenant/billing/veco", { method: "POST", body: new FormData(e.currentTarget) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error ?? "Could not upload");
      toast({ title: `${provider} receipt uploaded`, variant: "success" });
      (e.target as HTMLFormElement).reset();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-th-line bg-th-surface p-4">
      <div className="grid grid-cols-2 gap-3">
        <label className="text-xs text-th-muted">
          Electricity bill month *
          <select name="billingMonth" defaultValue={defaultMonth} className={input}>
            {months.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
        </label>
        <label className="text-xs text-th-muted">
          Amount paid (₱)
          <input name="amount" inputMode="decimal" className={input} placeholder="Optional" />
        </label>
      </div>
      <label className="block text-xs text-th-muted">
        Photo of the {provider} receipt *
        <input name="receipt" type="file" required accept="image/jpeg,image/png,image/webp,application/pdf" className="mt-1 block w-full text-sm text-th-ink file:mr-3 file:rounded-lg file:border-0 file:bg-th-raised file:px-3 file:py-2 file:text-th-ink" />
      </label>
      {error && <p className="text-sm text-th-danger" role="alert">{error}</p>}
      <Button type="submit" disabled={busy} variant="outline" className="w-full">{busy ? "Uploading…" : `Upload ${provider} receipt`}</Button>
    </form>
  );
}
