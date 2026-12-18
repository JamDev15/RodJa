"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PdfPages } from "@/components/contracts/pdf-pages";
import { toast } from "@/hooks/use-toast";
import { OwnerSignPanel } from "./owner-sign-panel";

export interface PdfDraftValues {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  monthlyRent: string;
  deposit: string;
  signEveryPage: boolean;
  pageCount: number;
}

/** A draft made from an uploaded PDF: check the pages, adjust details, then sign & send. */
export function PdfDraft({ initial, ownerName, tenantName, wordNotes = null }: { initial: PdfDraftValues; ownerName: string; tenantName: string; wordNotes?: string[] | null }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [saving, setSaving] = useState(false);

  async function save(silent = false): Promise<string | null> {
    if (!v.title.trim()) {
      toast({ title: "Give the contract a title", variant: "destructive" });
      return null;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/contracts/${v.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: v.title,
          startDate: v.startDate || null,
          endDate: v.endDate || null,
          monthlyRent: v.monthlyRent === "" ? null : Number(v.monthlyRent),
          deposit: v.deposit === "" ? null : Number(v.deposit),
          signEveryPage: v.signEveryPage,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Couldn't save");
      if (!silent) {
        toast({ title: "Saved", variant: "success" });
        router.refresh();
      }
      return v.id;
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Couldn't save", variant: "destructive" });
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!confirm("Delete this draft?")) return;
    const res = await fetch(`/api/contracts/${v.id}`, { method: "DELETE" });
    if (res.ok) router.push("/dashboard/contracts");
    else toast({ title: "Couldn't delete", variant: "destructive" });
  }

  const pages = `${v.pageCount} page${v.pageCount === 1 ? "" : "s"}`;
  return (
    <div className="space-y-6">
      {wordNotes && (
        <div className="rounded-xl border border-th-due/30 bg-th-due-soft p-4 text-sm text-th-due">
          <p className="font-semibold">Converted from your Word file. Read every page below before you sign.</p>
          <p>Spacing and page breaks can differ a little from Word. If something looks wrong, delete this draft and upload a PDF instead.</p>
          {wordNotes.map((n) => <p key={n}>{n}</p>)}
        </div>
      )}
      <div className="rounded-xl border border-th-line bg-th-surface p-5 space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="p-title">Title</Label>
            <Input id="p-title" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="p-start">Start date</Label>
            <Input id="p-start" type="date" value={v.startDate} onChange={(e) => setV({ ...v, startDate: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="p-end">End date</Label>
            <Input id="p-end" type="date" value={v.endDate} onChange={(e) => setV({ ...v, endDate: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="p-rent">Monthly rent (₱)</Label>
            <Input id="p-rent" type="number" min={0} value={v.monthlyRent} onChange={(e) => setV({ ...v, monthlyRent: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="p-dep">Security deposit (₱)</Label>
            <Input id="p-dep" type="number" min={0} value={v.deposit} onChange={(e) => setV({ ...v, deposit: e.target.value })} />
          </div>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-th-ink">Where do signatures go?</legend>
          <label className="flex items-start gap-2 text-sm text-th-ink/90">
            <input type="radio" name="p-sign-pages" className="mt-1" checked={v.signEveryPage} onChange={() => setV({ ...v, signEveryPage: true })} />
            <span><span className="font-medium">Every page</span> — the tenant signs all {pages} one by one.</span>
          </label>
          <label className="flex items-start gap-2 text-sm text-th-ink/90">
            <input type="radio" name="p-sign-pages" className="mt-1" checked={!v.signEveryPage} onChange={() => setV({ ...v, signEveryPage: false })} />
            <span className="font-medium">Last page only</span>
          </label>
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => save()} disabled={saving}><Save className="h-4 w-4" />{saving ? "Saving…" : "Save"}</Button>
          <Button variant="ghost" className="text-th-danger hover:text-th-danger" onClick={remove}><Trash2 className="h-4 w-4" />Delete draft</Button>
        </div>
      </div>

      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-semibold text-th-ink">{wordNotes ? "Your contract" : "Your PDF"} ({pages})</h2>
          <a href={`/api/contracts/${v.id}/pdf?inline=1`} target="_blank" rel="noreferrer" className="text-sm text-th-accent hover:underline">Open in new tab</a>
        </div>
        <div className="max-h-[70vh] overflow-y-auto rounded-xl bg-th-raised p-3">
          <PdfPages url={`/api/contracts/${v.id}/pdf?inline=1`} pageCount={v.pageCount} />
        </div>
      </section>

      <OwnerSignPanel
        ownerName={ownerName}
        tenantName={tenantName}
        description={`Your signature goes on ${v.signEveryPage ? "every page" : "the last page"}. The tenant then gets a private link to review and sign — no account needed. Both of you get the signed PDF by email.`}
        confirmText="Once you sign and send, this PDF can no longer be replaced. Continue?"
        busy={saving}
        prepare={() => save(true)}
      />
    </div>
  );
}
