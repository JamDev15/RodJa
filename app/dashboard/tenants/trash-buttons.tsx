"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";

async function call(url: string, method: string): Promise<boolean> {
  const res = await fetch(url, { method });
  if (res.ok) return true;
  const data = await res.json().catch(() => ({}));
  toast({ title: data.error ?? "Something went wrong", variant: "destructive" });
  return false;
}

export function RestoreTenantButton({ tenantId, name }: { tenantId: string; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button variant="secondary" disabled={busy} onClick={async () => {
      setBusy(true);
      if (await call(`/api/tenants/${tenantId}/restore`, "POST")) {
        toast({ title: `${name} restored`, variant: "success" });
        router.refresh();
      }
      setBusy(false);
    }}>
      <RotateCcw className="h-4 w-4" />Restore
    </Button>
  );
}

export function DeleteTenantButton({ tenantId, name }: { tenantId: string; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      className="flex items-center gap-1.5 rounded-lg border border-th-line bg-th-surface px-3 py-1.5 text-sm text-th-danger hover:bg-th-danger-soft disabled:opacity-50"
      onClick={async () => {
        if (!confirm(`Delete ${name}?\n\nThey'll be removed from your tenant list, can't log in to the portal, and stop getting reminders. Their bills, payments and contracts are kept, and you can restore them anytime from Tenants › Deleted tenants.`)) return;
        setBusy(true);
        if (await call(`/api/tenants/${tenantId}`, "DELETE")) {
          toast({ title: `${name} deleted`, description: "Restore anytime from Tenants › Deleted tenants.", variant: "success" });
          router.push("/dashboard/tenants");
          router.refresh();
        }
        setBusy(false);
      }}
    >
      <Trash2 className="h-3.5 w-3.5" />Delete
    </button>
  );
}

/** Owner: erase a tenant in Deleted tenants for good (type the name to confirm). */
export function PurgeTenantButton({ tenantId, name }: { tenantId: string; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      className="flex items-center gap-1.5 rounded-lg border border-th-danger/40 bg-th-surface px-3 py-1.5 text-sm text-th-danger hover:bg-th-danger-soft disabled:opacity-50"
      onClick={async () => {
        const typed = prompt(
          `Delete ${name} permanently?\n\nThis erases ${name} and everything about them: bills, payments, receipts, statements, contracts, repairs, messages and household. It can't be undone, and these amounts disappear from your reports.\n\nType their name to confirm:`
        );
        if (typed === null) return;
        if (typed.trim().toLowerCase() !== name.trim().toLowerCase()) {
          toast({ title: "The name didn't match, nothing was deleted", variant: "destructive" });
          return;
        }
        setBusy(true);
        const res = await fetch(`/api/tenants/${tenantId}/purge`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmName: typed }) });
        if (res.ok) {
          toast({ title: `${name} deleted permanently`, variant: "success" });
          window.location.reload();
        } else {
          const data = await res.json().catch(() => ({}));
          toast({ title: data.error ?? "Couldn't delete", variant: "destructive" });
        }
        setBusy(false);
      }}
    >
      <Trash2 className="h-3.5 w-3.5" />Delete permanently
    </button>
  );
}

/** Owner: erase everyone in Deleted tenants (type DELETE to confirm). */
export function PurgeAllButton({ count }: { count: number }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy || count === 0}
      className="flex items-center gap-1.5 rounded-lg border border-th-danger/40 bg-th-surface px-3 py-1.5 text-sm text-th-danger hover:bg-th-danger-soft disabled:opacity-50"
      onClick={async () => {
        const typed = prompt(`Delete all ${count} deleted tenant${count === 1 ? "" : "s"} permanently?\n\nThis erases them and everything about them: bills, payments, receipts, statements, contracts, repairs, messages and household. It can't be undone.\n\nType DELETE to confirm:`);
        if (typed === null) return;
        if (typed.trim() !== "DELETE") { toast({ title: "Not confirmed, nothing was deleted", variant: "destructive" }); return; }
        setBusy(true);
        const res = await fetch("/api/tenants/purge-all", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: "DELETE" }) });
        const data = await res.json().catch(() => ({}));
        if (res.ok) { toast({ title: `${data.deleted} tenant${data.deleted === 1 ? "" : "s"} deleted permanently`, variant: "success" }); window.location.reload(); }
        else toast({ title: data.error ?? "Couldn't delete", variant: "destructive" });
        setBusy(false);
      }}
    >
      <Trash2 className="h-3.5 w-3.5" />Delete all permanently
    </button>
  );
}
