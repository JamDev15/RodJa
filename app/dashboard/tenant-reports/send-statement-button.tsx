"use client";
import { useState } from "react";
import { Mail } from "lucide-react";
import { toast } from "@/hooks/use-toast";

/** Email one tenant their statement of account, with an optional note. */
export function SendStatementButton({ tenantId, tenantName, email }: { tenantId: string; tenantName: string; email: string | null }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);

  if (!email) {
    return <span className="text-xs text-th-faint" title="Add an email on the tenant's page to send it">No email</span>;
  }

  async function send() {
    setSending(true);
    try {
      const res = await fetch(`/api/tenants/${tenantId}/statement/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Couldn't send");
      toast({ title: `Statement sent to ${tenantName}`, description: data.to });
      setOpen(false);
      setNote("");
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Couldn't send", variant: "destructive" });
    } finally {
      setSending(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-th-line px-3 py-1.5 text-sm font-medium text-th-ink hover:bg-th-raised">
        <Mail className="h-4 w-4" /> Send to tenant
      </button>
    );
  }
  return (
    <div className="w-full space-y-2 rounded-lg border border-th-line bg-th-raised p-3 sm:w-80">
      <p className="text-sm text-th-ink">Email the PDF statement to <strong>{email}</strong>?</p>
      <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1000}
        placeholder="Optional note, e.g. Please settle the balance by Friday."
        className="w-full rounded-lg border border-th-line bg-th-surface px-3 py-2 text-base sm:text-sm text-th-ink placeholder:text-th-faint focus:border-th-accent focus:outline-none" />
      <div className="flex gap-2">
        <button type="button" onClick={send} disabled={sending}
          className="rounded-lg bg-th-brand px-3 py-1.5 text-sm text-th-on-brand hover:bg-th-brand-hover disabled:opacity-60">
          {sending ? "Sending…" : "Send"}
        </button>
        <button type="button" onClick={() => setOpen(false)} disabled={sending}
          className="rounded-lg border border-th-line px-3 py-1.5 text-sm text-th-muted hover:text-th-ink">Cancel</button>
      </div>
    </div>
  );
}
