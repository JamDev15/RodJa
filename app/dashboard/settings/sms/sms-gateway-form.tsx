"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { toast } from "@/hooks/use-toast";

interface Saved {
  last4: string;
  senderName: string | null;
  lastTestAt: string | null;
  lastTestOk: boolean | null;
  lastTestNote: string | null;
}
type Info = { ok: true; name: string; status: string; credits: number } | { ok: false; error: string };

export function SmsGatewayForm({ canEdit, initial, ownerPhone, platformAvailable, platformSender }: {
  canEdit: boolean;
  initial: Saved | null;
  ownerPhone: string;
  platformAvailable: boolean;
  platformSender: string;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState<Saved | null>(initial);
  const [apiKey, setApiKey] = useState("");
  const [sender, setSender] = useState(initial?.senderName ?? "");
  const [info, setInfo] = useState<Info | null>(null);
  const [phone, setPhone] = useState(ownerPhone);
  const [busy, setBusy] = useState(false);
  const [testNote, setTestNote] = useState<{ ok: boolean; note: string } | null>(
    initial?.lastTestAt && initial.lastTestNote ? { ok: !!initial.lastTestOk, note: initial.lastTestNote } : null
  );

  useEffect(() => {
    if (!initial) return;
    fetch("/api/account/sms").then((r) => r.json()).then((d) => d.info && setInfo(d.info)).catch(() => {});
  }, [initial]);

  async function save() {
    setBusy(true);
    try {
      const res = await fetch("/api/account/sms", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}), senderName: sender.trim() || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Couldn't save");
      setSaved((s) => ({ last4: data.last4, senderName: data.senderName, lastTestAt: s?.lastTestAt ?? null, lastTestOk: s?.lastTestOk ?? null, lastTestNote: s?.lastTestNote ?? null }));
      if (data.info) setInfo(data.info);
      setApiKey("");
      toast({ title: "Semaphore account connected", variant: "success" });
      router.refresh();
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Something went wrong", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    if (!confirm("Disconnect your Semaphore account? Texts will go back to the TenantHub account.")) return;
    setBusy(true);
    try {
      const res = await fetch("/api/account/sms", { method: "DELETE" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Couldn't disconnect");
      setSaved(null);
      setInfo(null);
      setSender("");
      toast({ title: "Disconnected", variant: "success" });
      router.refresh();
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Something went wrong", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    try {
      const res = await fetch("/api/account/sms/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone: phone.trim() }) });
      const data = await res.json().catch(() => ({}));
      const result = { ok: !!data.ok, note: data.note ?? data.error ?? "Failed" };
      setTestNote(result);
      toast({ title: result.ok ? "Test text sent" : "Test text failed", variant: result.ok ? "success" : "destructive" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="space-y-4 rounded-xl border border-th-line bg-th-surface p-4">
        <div>
          <h2 className="font-semibold text-th-ink">Your Semaphore account</h2>
          <p className="mt-1 text-sm text-th-muted">
            Sign up at semaphore.co, top up credits, then copy your API key from its Account page and paste it here.
            {saved
              ? ` Connected (key ending ${saved.last4}).`
              : platformAvailable
                ? ` Not connected — texts use the TenantHub account (sender ${platformSender}).`
                : " Not connected — SMS won't send until you connect one."}
          </p>
        </div>

        {info && (
          <p className={`rounded-lg px-3 py-2 text-sm ${info.ok ? "bg-th-paid-soft text-th-paid" : "bg-th-due-soft text-th-due"}`}>
            {info.ok
              ? `${info.name || "Semaphore account"} · ${info.status || "status unknown"} · ${info.credits.toLocaleString()} credits`
              : info.error}
          </p>
        )}

        {canEdit ? (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <div className="space-y-1">
              <Label htmlFor="sms-key">API key</Label>
              <PasswordInput id="sms-key" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={saved ? `•••• ${saved.last4} (leave empty to keep)` : "Paste your Semaphore API key"} autoComplete="off" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="sms-sender">Sender name (optional)</Label>
              <Input id="sms-sender" value={sender} onChange={(e) => setSender(e.target.value)} maxLength={11} placeholder="e.g. DAWSONRES" className="w-48" />
              <p className="text-xs text-th-faint">Only a name Semaphore has approved on your account, spelled exactly. Leave empty to use your account&apos;s default.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy || (!apiKey.trim() && !saved)}>{saved ? "Save" : "Connect"}</Button>
              {saved && <Button type="button" variant="outline" disabled={busy} onClick={disconnect}>Disconnect</Button>}
            </div>
          </form>
        ) : (
          <p className="text-sm text-th-muted">Only the account owner can change this.</p>
        )}
      </section>

      <section className="space-y-3 rounded-xl border border-th-line bg-th-surface p-4">
        <div>
          <h2 className="font-semibold text-th-ink">Send a test text</h2>
          <p className="mt-1 text-sm text-th-muted">Goes out exactly like a tenant reminder, and shows in Message History.</p>
        </div>
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); test(); }}>
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="09171234567" aria-label="Phone number" className="w-48" />
          <Button type="submit" variant="outline" disabled={busy || !phone.trim()}>Send test</Button>
        </form>
        {testNote && <p className={`text-sm ${testNote.ok ? "text-th-paid" : "text-th-due"}`}>{testNote.note}</p>}
      </section>
    </div>
  );
}
