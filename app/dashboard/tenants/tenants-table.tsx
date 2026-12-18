"use client";
import { useState } from "react";
import Link from "next/link";
import { Pencil, Search, Trash2, X } from "lucide-react";
import { matchesTenant, searchWords } from "@/lib/tenant-search";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { StatementLinks } from "@/components/dashboard/statement-downloads";

export interface TenantRow {
  id: string;
  name: string;
  unit: string;
  unitNumber: string;
  propertyName: string;
  phone: string;
  moveIn: string;
  /** Set in the Moved out list. */
  moveOut?: string;
  isActive: boolean;
  lastPayment: { month: string; status: string } | null;
}

/** Tenants list with an Edit mode: tick tenants, then delete them together (they go to Deleted tenants). */
export function TenantsTable({ rows: allRows, movedOut = false }: { rows: TenantRow[]; movedOut?: boolean }) {
  const [q, setQ] = useState("");
  const words = searchWords(q);
  const rows = words.length ? allRows.filter((r) => matchesTenant(words, r)) : allRows;
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const allPicked = rows.length > 0 && rows.every((r) => picked.has(r.id));
  const stop = () => { setEditing(false); setPicked(new Set()); };

  async function remove() {
    const names = allRows.filter((r) => picked.has(r.id)).map((r) => r.name);
    if (!window.confirm(`Delete ${names.length} tenant${names.length > 1 ? "s" : ""}?\n\n${names.join("\n")}\n\nThey move to Deleted (bills, payments and contracts are kept) and can be restored.`)) return;
    setBusy(true);
    try {
      const res = await fetch("/api/tenants/bulk-delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [...picked] }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Something went wrong");
      toast({ title: `${data.deleted} tenant${data.deleted === 1 ? "" : "s"} deleted`, description: data.skipped?.length ? `${data.skipped.length} couldn't be deleted` : undefined, variant: "success" });
      window.location.reload();
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Something went wrong", variant: "destructive" });
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <SearchBox value={q} onChange={setQ} placeholder="Search room (e.g. room 1), tenant name or phone" />
      <div className="flex flex-wrap items-center justify-end gap-2">
        {editing ? (
          <>
            <span className="mr-auto text-sm text-th-muted">{picked.size ? `${picked.size} selected` : "Tick the tenants to delete"}</span>
            <Button variant="outline" size="sm" onClick={stop} disabled={busy}><X className="mr-1 h-4 w-4" />Done</Button>
            <Button variant="destructive" size="sm" onClick={remove} disabled={busy || picked.size === 0}>
              <Trash2 className="mr-1 h-4 w-4" />{busy ? "Deleting…" : `Delete${picked.size ? ` (${picked.size})` : ""}`}
            </Button>
          </>
        ) : (
          rows.length > 0 && <Button variant="outline" size="sm" onClick={() => setEditing(true)}><Pencil className="mr-1 h-4 w-4" />Edit</Button>
        )}
      </div>
      <div className="rounded-xl border border-th-line overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-th-line bg-th-surface">
              {editing && (
                <th className="w-10 px-4 py-3">
                  <input type="checkbox" aria-label="Select all" className="h-4 w-4 accent-th-danger" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(rows.map((r) => r.id)))} />
                </th>
              )}
              <th className="text-left px-4 py-3 text-th-muted font-medium">Name</th>
              <th className="text-left px-4 py-3 text-th-muted font-medium hidden md:table-cell">Unit</th>
              <th className="text-left px-4 py-3 text-th-muted font-medium hidden lg:table-cell">Phone</th>
              <th className="text-left px-4 py-3 text-th-muted font-medium hidden md:table-cell">Move-in</th>
              <th className="text-left px-4 py-3 text-th-muted font-medium">{movedOut ? "Moved out" : "Status"}</th>
              <th className="text-left px-4 py-3 text-th-muted font-medium">{movedOut ? "Statement of account" : "Last Payment"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-th-line">
            {rows.length === 0 && (
              <tr><td colSpan={editing ? 7 : 6} className="py-8 text-center text-th-faint">No tenant matches &quot;{q}&quot;</td></tr>
            )}
            {rows.map((t) => (
              <tr
                key={t.id}
                onClick={editing ? () => toggle(t.id) : undefined}
                className={`transition-colors ${editing ? "cursor-pointer" : ""} ${picked.has(t.id) ? "bg-th-danger-soft" : "hover:bg-th-raised"}`}
              >
                {editing && (
                  <td className="px-4 py-3">
                    <input type="checkbox" aria-label={`Select ${t.name}`} className="h-4 w-4 accent-th-danger" checked={picked.has(t.id)} onChange={() => toggle(t.id)} onClick={(e) => e.stopPropagation()} />
                  </td>
                )}
                <td className="px-4 py-3">
                  {editing ? (
                    <span className="font-medium text-th-ink">{t.name}</span>
                  ) : (
                    <Link href={`/dashboard/tenants/${t.id}`} className="font-medium text-th-ink hover:text-th-accent transition-colors">{t.name}</Link>
                  )}
                </td>
                <td className="px-4 py-3 text-th-muted hidden md:table-cell">{t.unit}</td>
                <td className="px-4 py-3 text-th-muted hidden lg:table-cell">{t.phone}</td>
                <td className="px-4 py-3 text-th-muted hidden md:table-cell">{t.moveIn}</td>
                <td className="px-4 py-3">
                  {movedOut ? <span className="text-th-muted">{t.moveOut}</span> : <Badge variant={t.isActive ? "success" : "secondary"}>{t.isActive ? "Active" : "Past"}</Badge>}
                </td>
                <td className="px-4 py-3 text-th-muted">
                  {movedOut ? (editing ? null : <StatementLinks tenantId={t.id} />) : t.lastPayment ? (
                    <span className={t.lastPayment.status === "approved" ? "text-th-paid" : t.lastPayment.status === "late" ? "text-th-danger" : "text-th-due"}>{t.lastPayment.month}</span>
                  ) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Search input with a clear button, used above the tenant list. */
export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-th-faint" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label="Search tenants"
        className="w-full rounded-lg border border-th-line bg-th-surface py-2 pl-9 pr-9 text-base text-th-ink placeholder:text-th-faint focus:border-th-accent focus:outline-none sm:text-sm"
      />
      {value && (
        <button type="button" onClick={() => onChange("")} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-th-faint hover:text-th-ink">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
