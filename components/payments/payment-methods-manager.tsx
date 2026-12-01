"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ImagePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import type { PaymentMethodView } from "@/lib/payment-methods";
import { MethodBadge } from "./payment-method-logo";

const selectClass = "w-full rounded-lg border border-th-line bg-th-surface px-3 py-2 text-base text-th-ink focus:border-th-accent focus:outline-none sm:text-sm";

interface Draft {
  id?: string;
  type: string;
  bankName: string;
  otherBank: string;
  accountName: string;
  accountNumber: string;
  instructions: string;
  qr: File | null;
  qrPreview: string | null;
  removeQr: boolean;
}

function draftFrom(m: PaymentMethodView | null, banks: readonly string[], ownerName: string): Draft {
  if (!m) return { type: "GCASH", bankName: banks[0], otherBank: "", accountName: ownerName, accountNumber: "", instructions: "", qr: null, qrPreview: null, removeQr: false };
  const known = m.type === "BANK" && m.bankName && banks.includes(m.bankName);
  return {
    id: m.id,
    type: m.type,
    bankName: m.type === "BANK" ? (known ? m.bankName! : "__other") : banks[0],
    otherBank: m.type === "OTHER" || (m.type === "BANK" && !known) ? m.bankName ?? "" : "",
    accountName: m.accountName,
    accountNumber: m.accountNumber,
    instructions: m.instructions ?? "",
    qr: null,
    qrPreview: m.qrFileId ? `/api/files/${m.qrFileId}` : null,
    removeQr: false,
  };
}

/** Owner: add, edit, reorder and remove the ways tenants can pay. */
export function PaymentMethodsManager({ methods, banks, ownerName }: { methods: PaymentMethodView[]; banks: readonly string[]; ownerName: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const qrInput = useRef<HTMLInputElement>(null);

  async function save() {
    if (!draft) return;
    const fd = new FormData();
    fd.set("type", draft.type);
    const bankName = draft.type === "BANK" ? (draft.bankName === "__other" ? draft.otherBank : draft.bankName) : draft.type === "OTHER" ? draft.otherBank : "";
    fd.set("bankName", bankName);
    fd.set("accountName", draft.accountName);
    fd.set("accountNumber", draft.accountNumber);
    fd.set("instructions", draft.instructions);
    if (draft.qr) fd.set("qr", draft.qr);
    if (draft.removeQr) fd.set("removeQr", "true");
    setBusy(true);
    try {
      const res = await fetch(draft.id ? `/api/payment-methods/${draft.id}` : "/api/payment-methods", { method: draft.id ? "PATCH" : "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Couldn't save");
      toast({ title: draft.id ? "Saved" : "Payment method added", description: "Tenants see it in their portal.", variant: "success" });
      setDraft(null);
      router.refresh();
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Couldn't save", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  async function act(id: string, init: RequestInit, done?: string) {
    const res = await fetch(`/api/payment-methods/${id}`, init);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return toast({ title: data.error ?? "Something went wrong", variant: "destructive" });
    }
    if (done) toast({ title: done, variant: "success" });
    router.refresh();
  }
  const json = (body: unknown): RequestInit => ({ method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  const realMethods = methods.filter((m) => !m.id.startsWith("legacy-"));

  return (
    <div className="space-y-4">
      {realMethods.length === 0 && !draft && (
        <p className="rounded-xl border border-dashed border-th-line p-6 text-center text-sm text-th-muted">
          No payment methods yet. Add GCash, Maya or a bank account so tenants know where to pay.
        </p>
      )}

      <ul className="space-y-3">
        {realMethods.map((m, i) => (
          <li key={m.id} className={`flex gap-3 rounded-xl border border-th-line bg-th-surface p-4 ${m.active ? "" : "opacity-60"}`}>
            {m.qrFileId ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/files/${m.qrFileId}`} alt="" className="h-20 w-20 shrink-0 rounded-lg border border-th-line bg-white object-contain" />
            ) : (
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg border border-dashed border-th-line text-center text-[10px] text-th-faint">No QR</div>
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <MethodBadge type={m.type} label={m.label} />
                {!m.active && <span className="text-xs text-th-faint">Hidden from tenants</span>}
              </div>
              <p className="truncate text-sm font-medium text-th-ink">{m.accountName}</p>
              <p className="truncate font-mono text-sm text-th-ink">{m.accountNumber}</p>
              {m.instructions && <p className="text-xs text-th-muted">{m.instructions}</p>}
              <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-xs">
                <button type="button" className="inline-flex items-center gap-1 text-th-accent hover:underline" onClick={() => setDraft(draftFrom(m, banks, ownerName))}><Pencil className="h-3 w-3" />Edit</button>
                <button type="button" className="text-th-accent hover:underline" onClick={() => act(m.id, json({ active: !m.active }), m.active ? "Hidden from tenants" : "Shown to tenants")}>{m.active ? "Hide" : "Show"}</button>
                {i > 0 && <button type="button" aria-label="Move up" className="text-th-muted hover:text-th-ink" onClick={() => act(m.id, json({ move: "up" }))}><ArrowUp className="h-3.5 w-3.5" /></button>}
                {i < realMethods.length - 1 && <button type="button" aria-label="Move down" className="text-th-muted hover:text-th-ink" onClick={() => act(m.id, json({ move: "down" }))}><ArrowDown className="h-3.5 w-3.5" /></button>}
                <button type="button" className="inline-flex items-center gap-1 text-th-danger hover:underline" onClick={() => confirm(`Remove ${m.label}?`) && act(m.id, { method: "DELETE" }, "Removed")}><Trash2 className="h-3 w-3" />Remove</button>
              </div>
            </div>
          </li>
        ))}
      </ul>

      {!draft ? (
        <Button onClick={() => setDraft(draftFrom(null, banks, ownerName))}><Plus className="h-4 w-4" />Add payment method</Button>
      ) : (
        <div className="space-y-4 rounded-xl border border-th-accent/40 bg-th-surface p-4">
          <h2 className="font-semibold text-th-ink">{draft.id ? "Edit payment method" : "New payment method"}</h2>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-th-ink">Type</legend>
            <div className="flex flex-wrap gap-2">
              {[["GCASH", "GCash"], ["MAYA", "Maya"], ["BANK", "Bank transfer"], ["OTHER", "Other"]].map(([v, l]) => (
                <button key={v} type="button" aria-pressed={draft.type === v} onClick={() => setDraft({ ...draft, type: v })}
                  className={`rounded-lg border px-3 py-1.5 text-sm ${draft.type === v ? "border-th-brand bg-th-brand text-th-on-brand" : "border-th-line text-th-ink hover:bg-th-raised"}`}>
                  {l}
                </button>
              ))}
            </div>
          </fieldset>

          {draft.type === "BANK" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="pm-bank">Bank</Label>
                <select id="pm-bank" className={selectClass} value={draft.bankName} onChange={(e) => setDraft({ ...draft, bankName: e.target.value })}>
                  {banks.map((b) => <option key={b} value={b}>{b}</option>)}
                  <option value="__other">Other bank…</option>
                </select>
              </div>
              {draft.bankName === "__other" && (
                <div className="space-y-1">
                  <Label htmlFor="pm-otherbank">Bank name</Label>
                  <Input id="pm-otherbank" value={draft.otherBank} onChange={(e) => setDraft({ ...draft, otherBank: e.target.value })} />
                </div>
              )}
            </div>
          )}
          {draft.type === "OTHER" && (
            <div className="space-y-1">
              <Label htmlFor="pm-service">Name (e.g. ShopeePay, GrabPay, Cash at the office)</Label>
              <Input id="pm-service" value={draft.otherBank} onChange={(e) => setDraft({ ...draft, otherBank: e.target.value })} />
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="pm-name">Account name</Label>
              <Input id="pm-name" value={draft.accountName} onChange={(e) => setDraft({ ...draft, accountName: e.target.value })} placeholder="Name on the account" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pm-number">{draft.type === "GCASH" || draft.type === "MAYA" ? "Mobile number" : "Account number"}</Label>
              <Input id="pm-number" inputMode={draft.type === "GCASH" || draft.type === "MAYA" ? "tel" : "text"} value={draft.accountNumber} onChange={(e) => setDraft({ ...draft, accountNumber: e.target.value })} placeholder={draft.type === "GCASH" || draft.type === "MAYA" ? "09xx xxx xxxx" : "0012 3456 7890"} />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="pm-notes">Notes for tenants (optional)</Label>
            <Input id="pm-notes" value={draft.instructions} maxLength={300} onChange={(e) => setDraft({ ...draft, instructions: e.target.value })} placeholder="e.g. Put your room number in the message" />
          </div>

          <div className="space-y-2">
            <Label>QR code (optional)</Label>
            <div className="flex items-center gap-3">
              {draft.qrPreview && !draft.removeQr ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={draft.qrPreview} alt="QR preview" className="h-24 w-24 rounded-lg border border-th-line bg-white object-contain" />
              ) : (
                <div className="flex h-24 w-24 items-center justify-center rounded-lg border border-dashed border-th-line text-th-faint"><ImagePlus className="h-6 w-6" /></div>
              )}
              <div className="space-y-1 text-sm">
                <button type="button" className="font-medium text-th-accent hover:underline" onClick={() => qrInput.current?.click()}>{draft.qrPreview && !draft.removeQr ? "Change QR" : "Upload QR"}</button>
                {draft.qrPreview && !draft.removeQr && (
                  <button type="button" className="block text-th-muted hover:text-th-ink" onClick={() => setDraft({ ...draft, qr: null, qrPreview: null, removeQr: true })}>Remove QR</button>
                )}
                <p className="text-xs text-th-faint">Screenshot your QR from the GCash, Maya or bank app (“Receive money” / “My QR”).</p>
              </div>
              <input ref={qrInput} type="file" accept="image/*" className="hidden" onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                if (!f.type.startsWith("image/")) return toast({ title: "Choose an image", variant: "destructive" });
                if (f.size > 5 * 1024 * 1024) return toast({ title: "The image is larger than 5 MB", variant: "destructive" });
                setDraft({ ...draft, qr: f, qrPreview: URL.createObjectURL(f), removeQr: false });
              }} />
            </div>
          </div>

          <div className="flex gap-2">
            <Button onClick={save} disabled={busy}>{busy ? "Saving…" : draft.id ? "Save" : "Add"}</Button>
            <Button variant="ghost" onClick={() => setDraft(null)}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  );
}
