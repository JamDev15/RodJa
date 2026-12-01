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
