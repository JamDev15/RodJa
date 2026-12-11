"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";

/** Platform admin: the SMS sender name this landlord's tenant texts go out as. */
export function SmsSenderForm({ accountId, current, fallback }: { accountId: string; current: string | null; fallback: string }) {
  const [name, setName] = useState(current ?? "");
  const [saved, setSaved] = useState(current ?? "");
  const [loading, setLoading] = useState(false);

  async function save(value: string) {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/accounts/${accountId}/sms-sender`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: value.trim() || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Couldn't save the sender name");
      setName(data.name ?? "");
      setSaved(data.name ?? "");
      toast({ title: data.name ? `Texts to tenants now come from ${data.name}` : `Texts to tenants now come from ${fallback}`, variant: "success" });
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Something went wrong", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-th-line bg-th-surface p-4">
      <div>
        <h2 className="font-semibold text-th-ink">SMS sender name</h2>
        <p className="mt-1 text-sm text-th-muted">
          Texts to this landlord&apos;s tenants show this name. Only enter a name after Semaphore has approved it, spelled exactly the same.
          Leave it empty to use <span className="font-medium text-th-ink">{fallback}</span>.
        </p>
      </div>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save(name);
        }}
      >
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={11}
          placeholder={fallback}
          aria-label="SMS sender name"
          className="w-48"
        />
        <Button type="submit" disabled={loading || name.trim() === saved}>Save</Button>
        {saved && (
          <Button type="button" variant="outline" disabled={loading} onClick={() => save("")}>Use {fallback}</Button>
        )}
      </form>
      <p className="text-xs text-th-faint">Currently: {saved || `${fallback} (default)`}</p>
    </section>
  );
}
