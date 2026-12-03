"use client";
import { useState } from "react";
import Link from "next/link";
import { Pencil, Trash2, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { ChannelAvatar } from "@/components/channels/channel-chat";

export interface ChannelRow {
  id: string;
  name: string;
  photoFileId: string | null;
  memberCount: number;
  preview: string;
  when: string | null;
  unread: number;
}

/** The channel list with an Edit mode: tick channels, then delete them together. */
export function ChannelsList({ rows }: { rows: ChannelRow[] }) {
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
  const allPicked = picked.size === rows.length;

  async function remove() {
    const names = rows.filter((r) => picked.has(r.id)).map((r) => r.name);
    if (!window.confirm(`Delete ${names.length} channel${names.length > 1 ? "s" : ""}?\n\n${names.join("\n")}\n\nTheir messages are deleted too and tenants won't see them any more. This can't be undone.`)) return;
    setBusy(true);
    try {
      const res = await fetch("/api/channels/bulk-delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [...picked] }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Something went wrong");
      toast({ title: `${data.deleted} channel${data.deleted === 1 ? "" : "s"} deleted`, variant: "success" });
      window.location.reload();
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Something went wrong", variant: "destructive" });
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {editing ? (
          <>
            <label className="mr-auto flex items-center gap-2 text-sm text-th-muted">
              <input type="checkbox" className="h-4 w-4 accent-th-danger" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(rows.map((r) => r.id)))} />
              {picked.size ? `${picked.size} selected` : "Select all"}
            </label>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => { setEditing(false); setPicked(new Set()); }}><X className="mr-1 h-4 w-4" />Done</Button>
            <Button variant="destructive" size="sm" disabled={busy || picked.size === 0} onClick={remove}>
              <Trash2 className="mr-1 h-4 w-4" />{busy ? "Deleting…" : `Delete${picked.size ? ` (${picked.size})` : ""}`}
            </Button>
          </>
        ) : (
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}><Pencil className="mr-1 h-4 w-4" />Edit</Button>
        )}
      </div>
      <ul className="divide-y divide-th-line overflow-hidden rounded-xl border border-th-line bg-th-surface">
        {rows.map((c) => {
          const inner = (
            <>
              {editing && <input type="checkbox" aria-label={`Select ${c.name}`} className="h-4 w-4 shrink-0 accent-th-danger" checked={picked.has(c.id)} onChange={() => toggle(c.id)} onClick={(e) => e.stopPropagation()} />}
              <ChannelAvatar name={c.name} photoFileId={c.photoFileId} size={44} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate font-medium text-th-ink">{c.name}</p>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs text-th-faint"><Users className="h-3 w-3" />{c.memberCount}</span>
                </div>
                <p className="truncate text-sm text-th-muted">{c.preview}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                {c.when && <span className="text-xs text-th-faint">{c.when}</span>}
                {c.unread > 0 && <span className="rounded-full bg-th-brand px-2 py-0.5 text-xs font-semibold text-th-on-brand">{c.unread}</span>}
              </div>
            </>
          );
          return (
            <li key={c.id}>
              {editing ? (
                <div onClick={() => toggle(c.id)} className={`flex cursor-pointer items-center gap-3 px-4 py-3 ${picked.has(c.id) ? "bg-th-danger-soft" : "hover:bg-th-raised"}`}>{inner}</div>
              ) : (
                <Link href={`/dashboard/channels/${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-th-raised">{inner}</Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
