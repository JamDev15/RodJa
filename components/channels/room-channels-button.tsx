"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { DoorOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";

/** "One group chat per room": pick a property, create a group chat for each occupied room. */
export function RoomChannelsButton({ properties }: { properties: { id: string; name: string; rooms: number }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [propertyId, setPropertyId] = useState(properties[0]?.id ?? "");
  const [includeEmpty, setIncludeEmpty] = useState(false);
  const [busy, setBusy] = useState(false);
  if (properties.length === 0) return null;

  async function create() {
    setBusy(true);
    try {
      const res = await fetch("/api/channels/rooms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ propertyId, includeEmpty }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Couldn't create room channels");
      toast({
        title: data.created ? `${data.created} room channel${data.created === 1 ? "" : "s"} created` : "Every room already has a channel",
        description: data.created ? "Each has that room's tenant. Their household sees it through their own login." : undefined,
        variant: "success",
      });
      setOpen(false);
      router.refresh();
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Couldn't create room channels", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}><DoorOpen className="h-4 w-4" /> One group chat per room</Button>
    );
  }
  return (
    <div className="w-full space-y-3 rounded-xl border border-th-line bg-th-surface p-4">
      <p className="text-sm text-th-ink">
        Creates a group chat for each room (e.g. “Room 1”, “Room 2”) with whoever lives there. When tenants move in or out, the channel updates itself.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Property" value={propertyId} onChange={(e) => setPropertyId(e.target.value)} className="rounded-lg border border-th-line bg-th-surface px-3 py-2 text-sm text-th-ink">
          {properties.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.rooms} rooms)</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-th-muted">
          <input type="checkbox" checked={includeEmpty} onChange={(e) => setIncludeEmpty(e.target.checked)} /> Include empty rooms
        </label>
      </div>
      <div className="flex gap-2">
        <Button onClick={create} disabled={busy || !propertyId}>{busy ? "Creating…" : "Create room channels"}</Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </div>
  );
}
