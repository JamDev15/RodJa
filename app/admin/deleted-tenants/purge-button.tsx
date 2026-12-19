"use client";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "@/hooks/use-toast";

/** Erase deleted tenants: everyone (no ids) or one. Asks for a typed confirmation. */
export function AdminPurgeButton({ ids, label, count }: { ids?: string[]; label: string; count: number }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy || count === 0}
      className="inline-flex items-center gap-1.5 rounded-lg border border-th-danger/40 bg-th-surface px-3 py-1.5 text-sm text-th-danger hover:bg-th-danger-soft disabled:opacity-50"
      onClick={async () => {
        const typed = prompt(`Permanently delete ${count} deleted tenant${count === 1 ? "" : "s"}${ids ? "" : " in ALL accounts"}?\n\nTheir bills, payments, receipts, statements, contracts, repairs and messages are erased for good (a final PDF and Excel statement stays in the owner's account). Owners can't restore them, and the amounts disappear from their reports.\n\nType DELETE ALL to confirm:`);
        if (typed === null) return;
        if (typed.trim() !== "DELETE ALL") { toast({ title: "Not confirmed, nothing was deleted", variant: "destructive" }); return; }
        setBusy(true);
        const res = await fetch("/api/admin/deleted-tenants", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: "DELETE ALL", ...(ids ? { ids } : {}) }) });
        const data = await res.json().catch(() => ({}));
        if (res.ok) { toast({ title: `${data.deleted} tenant${data.deleted === 1 ? "" : "s"} deleted permanently`, variant: "success" }); window.location.reload(); }
        else toast({ title: data.error ?? "Couldn't delete", variant: "destructive" });
        setBusy(false);
      }}
    >
      <Trash2 className="h-3.5 w-3.5" />{label}
    </button>
  );
}
