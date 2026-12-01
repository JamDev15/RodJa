"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import type { ChannelTenantOption } from "@/lib/channel-tenants";
import { TenantPicker } from "./tenant-picker";

/** New channel: name, photo, description, who's in it, and whether tenants can post. */
export function NewChannelForm({ tenants }: { tenants: ChannelTenantOption[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [tenantsCanPost, setTenantsCanPost] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);

  function pickPhoto(f: File | undefined) {
    if (!f) return;
    if (!f.type.startsWith("image/")) return toast({ title: "Choose an image (JPG or PNG)", variant: "destructive" });
    if (f.size > 5 * 1024 * 1024) return toast({ title: "The photo is larger than 5 MB", variant: "destructive" });
    setPhoto(f);
    setPreview(URL.createObjectURL(f));
  }

  async function create() {
    if (!name.trim()) return toast({ title: "Give the channel a name", variant: "destructive" });
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("name", name.trim());
      fd.set("description", description.trim());
      fd.set("tenantsCanPost", String(tenantsCanPost));
      fd.set("tenantIds", JSON.stringify([...selected]));
      if (photo) fd.set("photo", photo);
      const res = await fetch("/api/channels", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Couldn't create the channel");
      toast({ title: "Channel created", variant: "success" });
      router.push(`/dashboard/channels/${data.id}`);
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Couldn't create the channel", variant: "destructive" });
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5 rounded-xl border border-th-line bg-th-surface p-5">
      <div className="flex items-center gap-4">
        <button type="button" onClick={() => photoInput.current?.click()} className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-th-line text-th-muted hover:bg-th-raised" aria-label="Add a channel photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {preview ? <img src={preview} alt="" className="h-full w-full object-cover" /> : <ImagePlus className="h-6 w-6" />}
        </button>
        <input ref={photoInput} type="file" accept="image/*" className="hidden" onChange={(e) => { pickPhoto(e.target.files?.[0]); e.target.value = ""; }} />
        <div className="min-w-0 flex-1 space-y-2">
          <Label htmlFor="ch-name">Channel name</Label>
          <Input id="ch-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="e.g. Building A, 2nd floor, All tenants" />
        </div>
        {photo && (
          <button type="button" onClick={() => { setPhoto(null); setPreview(null); }} className="self-start text-th-muted hover:text-th-ink" aria-label="Remove photo"><X className="h-4 w-4" /></button>
        )}
      </div>
      <div className="space-y-2">
        <Label htmlFor="ch-desc">Description (optional)</Label>
        <Input id="ch-desc" value={description} maxLength={300} onChange={(e) => setDescription(e.target.value)} placeholder="What this channel is for" />
      </div>
      <div className="space-y-2">
        <Label>Tenants in this channel</Label>
        <TenantPicker tenants={tenants} selected={selected} onChange={setSelected} />
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-th-ink">Who can post?</legend>
        <label className="flex items-start gap-2 text-sm text-th-ink/90">
          <input type="radio" name="who-posts" className="mt-1" checked={tenantsCanPost} onChange={() => setTenantsCanPost(true)} />
          <span><span className="font-medium">Everyone</span> — a group chat; tenants can reply.</span>
        </label>
        <label className="flex items-start gap-2 text-sm text-th-ink/90">
          <input type="radio" name="who-posts" className="mt-1" checked={!tenantsCanPost} onChange={() => setTenantsCanPost(false)} />
          <span><span className="font-medium">Only the office</span> — announcements; tenants read only.</span>
        </label>
      </fieldset>
      <Button onClick={create} disabled={busy}>{busy ? "Creating…" : "Create channel"}</Button>
    </div>
  );
}
