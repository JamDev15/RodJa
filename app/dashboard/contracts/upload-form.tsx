"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { defaultContractTitle } from "@/lib/contract-template";
import { CONTRACT_FILE_ACCEPT } from "@/lib/contract-files";
import type { TenantOption } from "./contract-editor";

const MAX_BYTES = 4 * 1024 * 1024;
const selectClass =
  "w-full rounded-lg border border-th-line bg-th-surface px-3 py-2 text-base sm:text-sm text-th-ink focus:border-th-accent focus:outline-none";

function addYear(iso: string): string {
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function checkFile(f: File): string | null {
  const ok = f.type === "application/pdf" || /\.(pdf|docx)$/i.test(f.name);
  if (!ok) {
    return /\.(doc|odt|rtf|pages)$/i.test(f.name)
      ? "Save this file as .docx or PDF first (File › Save As, or Download), then upload that."
      : "Please choose a PDF or Word (.docx) file.";
  }
  if (f.size > MAX_BYTES) return "The file is larger than 4 MB. Compress it (or remove scanned photos) and try again.";
  return null;
}

/** New contract from the owner's own PDF: drag it in, pick the tenant, then sign & send on the next screen. */
export function UploadContractForm({ tenants, preselectTenantId }: { tenants: TenantOption[]; preselectTenantId?: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const pre = tenants.find((t) => t.id === preselectTenantId);
  const [v, setV] = useState(() => ({
    tenantId: pre?.id ?? "",
    title: pre ? defaultContractTitle(pre.unitNumber) : "",
    startDate: pre?.moveInDate ?? "",
    endDate: pre ? addYear(pre.moveInDate) : "",
    monthlyRent: pre ? String(pre.rentAmount) : "",
    deposit: pre?.depositAmount != null ? String(pre.depositAmount) : "",
    signEveryPage: true,
  }));
  const tenant = tenants.find((t) => t.id === v.tenantId);

  function pickTenant(id: string) {
    const t = tenants.find((x) => x.id === id);
    if (!t) return setV({ ...v, tenantId: id });
    const startDate = v.startDate || t.moveInDate;
    setV({
      ...v,
      tenantId: id,
      title: v.title || defaultContractTitle(t.unitNumber),
      startDate,
      endDate: v.endDate || addYear(startDate),
      monthlyRent: v.monthlyRent || String(t.rentAmount),
      deposit: v.deposit || (t.depositAmount != null ? String(t.depositAmount) : ""),
    });
  }

  function choose(f: File | undefined | null) {
    if (!f) return;
    const problem = checkFile(f);
    if (problem) return toast({ title: problem, variant: "destructive" });
    setFile(f);
    if (!v.title.trim()) setV((cur) => ({ ...cur, title: f.name.replace(/\.(pdf|docx)$/i, "").slice(0, 200) }));
  }

  async function upload() {
    if (!v.tenantId) return toast({ title: "Choose a tenant first", variant: "destructive" });
    if (!v.title.trim()) return toast({ title: "Give the contract a title", variant: "destructive" });
    if (!file) return toast({ title: "Add the file first", variant: "destructive" });
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("tenantId", v.tenantId);
      fd.set("title", v.title.trim());
      if (v.startDate) fd.set("startDate", v.startDate);
      if (v.endDate) fd.set("endDate", v.endDate);
      if (v.monthlyRent) fd.set("monthlyRent", v.monthlyRent);
      if (v.deposit) fd.set("deposit", v.deposit);
      fd.set("signEveryPage", String(v.signEveryPage));
      fd.set("file", file);
      const res = await fetch("/api/contracts/upload", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? (res.status === 413 ? "The file is too large (max 4 MB)." : "Couldn't upload the file"));
      toast({ title: "Contract uploaded", description: "Check the pages, then sign and send it.", variant: "success" });
      router.push(`/dashboard/contracts/${data.id}`);
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Couldn't upload the file", variant: "destructive" });
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-th-line bg-th-surface p-5 space-y-5">
      <div
        role="button"
        tabIndex={0}
        aria-label="Choose or drop a PDF or Word file"
        onClick={() => input.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); choose(e.dataTransfer.files?.[0]); }}
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
          dragging ? "border-th-accent bg-th-brand-soft" : "border-th-line hover:bg-th-raised"
        }`}
      >
        <input ref={input} type="file" accept={CONTRACT_FILE_ACCEPT} className="hidden" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
        {file ? (
          <div className="flex items-center gap-3 text-left">
            <FileText className="h-8 w-8 shrink-0 text-th-accent" />
            <div className="min-w-0">
              <p className="truncate font-medium text-th-ink">{file.name}</p>
              <p className="text-xs text-th-muted">{file.size < 1024 * 1024 ? `${Math.max(1, Math.round(file.size / 1024))} KB` : `${(file.size / 1024 / 1024).toFixed(1)} MB`} · click to choose another</p>
            </div>
            <button type="button" aria-label="Remove file" onClick={(e) => { e.stopPropagation(); setFile(null); }} className="rounded p-1 text-th-muted hover:text-th-ink"><X className="h-4 w-4" /></button>
          </div>
        ) : (
          <>
            <Upload className="h-8 w-8 text-th-muted" />
            <p className="font-medium text-th-ink">Drag your contract here (PDF or Word), or click to choose it</p>
            <p className="text-xs text-th-muted">PDF or Word (.docx), up to 4 MB. Word files are turned into a PDF for signing.</p>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="u-tenant">Tenant</Label>
          <select id="u-tenant" className={selectClass} value={v.tenantId} onChange={(e) => pickTenant(e.target.value)}>
            <option value="">Choose a tenant…</option>
            {tenants.map((t) => (
              <option key={t.id} value={t.id}>{t.name} — {t.propertyName} Unit {t.unitNumber}</option>
            ))}
          </select>
          {tenant && !tenant.email && (
            <p className="text-xs text-th-due">This tenant has no email on file — they&apos;ll sign from their portal or a link you send them.</p>
          )}
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="u-title">Title</Label>
          <Input id="u-title" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} placeholder="Residential Lease Agreement" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="u-start">Start date</Label>
          <Input id="u-start" type="date" value={v.startDate} onChange={(e) => setV({ ...v, startDate: e.target.value })} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="u-end">End date</Label>
          <Input id="u-end" type="date" value={v.endDate} onChange={(e) => setV({ ...v, endDate: e.target.value })} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="u-rent">Monthly rent (₱)</Label>
          <Input id="u-rent" type="number" min={0} value={v.monthlyRent} onChange={(e) => setV({ ...v, monthlyRent: e.target.value })} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="u-dep">Security deposit (₱)</Label>
          <Input id="u-dep" type="number" min={0} value={v.deposit} onChange={(e) => setV({ ...v, deposit: e.target.value })} />
        </div>
      </div>
      <p className="text-xs text-th-faint">Term, rent and deposit are for your records and the contract list; the file itself is what gets signed.</p>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-th-ink">Where do signatures go?</legend>
        <label className="flex items-start gap-2 text-sm text-th-ink/90">
          <input type="radio" name="sign-pages" className="mt-1" checked={v.signEveryPage} onChange={() => setV({ ...v, signEveryPage: true })} />
          <span><span className="font-medium">Every page</span> — the tenant signs each page one by one (like initialling every page).</span>
        </label>
        <label className="flex items-start gap-2 text-sm text-th-ink/90">
          <input type="radio" name="sign-pages" className="mt-1" checked={!v.signEveryPage} onChange={() => setV({ ...v, signEveryPage: false })} />
          <span><span className="font-medium">Last page only</span></span>
        </label>
      </fieldset>

      <Button onClick={upload} disabled={busy}><Upload className="h-4 w-4" />{busy ? "Uploading…" : "Upload & continue"}</Button>
    </div>
  );
}
