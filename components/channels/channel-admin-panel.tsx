"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, CalendarClock, ImagePlus, Pause, Play, Repeat, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import type { ChannelTenantOption } from "@/lib/channel-tenants";
import { TenantPicker } from "./tenant-picker";

interface Props {
  channel: { id: string; name: string; description: string | null; photoFileId: string | null; tenantsCanPost: boolean; archived: boolean; roomChannel?: boolean };
  /** For room channels: who's in it (read-only). */
  memberNames?: string[];
  memberIds: string[];
  tenants: ChannelTenantOption[];
  scheduled: { id: string; body: string; sentAt: string; emailMembers: boolean }[];
  schedules: { id: string; body: string; rule: string; nextRunAt: string; active: boolean; emailMembers: boolean }[];
}

const TEMPLATES = [
  { label: "Rent reminder", body: "Friendly reminder: this month's rent is due soon. You can pay and upload your proof in the portal. Thank you!" },
  { label: "Garbage collection", body: "Reminder: garbage collection is tomorrow morning. Please bring your trash to the collection area tonight." },
  { label: "Meter reading", body: "Meter reading is this week. Please make sure your water and electric meters can be reached." },
  { label: "Cleaning day", body: "Common-area cleaning is scheduled today. Please keep hallways clear. Thank you!" },
];
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const fmt = (iso: string) => new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" }).format(new Date(iso));
const selectClass = "rounded-lg border border-th-line bg-th-surface px-2 py-1.5 text-sm text-th-ink focus:border-th-accent focus:outline-none";

async function call(url: string, init: RequestInit): Promise<boolean> {
  const res = await fetch(url, init);
  if (res.ok) return true;
  const data = await res.json().catch(() => ({}));
  toast({ title: data.error ?? "Something went wrong", variant: "destructive" });
  return false;
}

/** Office side panel: members, scheduled posts, automatic updates, settings. */
export function ChannelAdminPanel({ channel, memberIds, memberNames = [], tenants, scheduled, schedules }: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<"members" | "auto" | "settings">("members");
  const base = `/api/channels/${channel.id}`;

  // Members
  const [selected, setSelected] = useState(new Set(memberIds));
  const dirty = selected.size !== memberIds.length || memberIds.some((id) => !selected.has(id));
  async function saveMembers() {
    if (await call(`${base}/members`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tenantIds: [...selected] }) })) {
      toast({ title: "Members updated", variant: "success" });
      router.refresh();
    }
  }

  // Automatic updates
  const [auto, setAuto] = useState({ body: "", frequency: "MONTHLY", dayOfWeek: "1", dayOfMonth: "1", hour: "8", emailMembers: false });
  async function addSchedule() {
    if (!auto.body.trim()) return toast({ title: "Write the message first", variant: "destructive" });
    const ok = await call(`${base}/schedules`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...auto, dayOfWeek: Number(auto.dayOfWeek), dayOfMonth: Number(auto.dayOfMonth), hour: Number(auto.hour) }),
    });
    if (ok) {
      toast({ title: "Automatic update saved", variant: "success" });
      setAuto({ ...auto, body: "" });
      router.refresh();
    }
  }

  // Settings
  const [name, setName] = useState(channel.name);
  const [description, setDescription] = useState(channel.description ?? "");
  const [tenantsCanPost, setTenantsCanPost] = useState(channel.tenantsCanPost);
  async function saveSettings(extra: Record<string, string> = {}, photo?: File) {
    const fd = new FormData();
    fd.set("name", name);
    fd.set("description", description);
    fd.set("tenantsCanPost", String(tenantsCanPost));
    for (const [k, v] of Object.entries(extra)) fd.set(k, v);
    if (photo) fd.set("photo", photo);
    if (await call(base, { method: "PATCH", body: fd })) {
      toast({ title: "Saved", variant: "success" });
      router.refresh();
    }
  }

  const tabBtn = (key: typeof tab, label: string) => (
    <button type="button" onClick={() => setTab(key)} aria-pressed={tab === key}
      className={`flex-1 rounded-md px-2 py-1.5 text-sm font-medium ${tab === key ? "bg-th-brand text-th-on-brand" : "text-th-muted hover:text-th-ink"}`}>
      {label}
    </button>
  );

  return (
    <aside className="space-y-4">
      {scheduled.length > 0 && (
        <section className="rounded-xl border border-th-line bg-th-surface p-4">
          <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-th-ink"><CalendarClock className="h-4 w-4" /> Scheduled ({scheduled.length})</h2>
          <ul className="space-y-2">
            {scheduled.map((m) => (
              <li key={m.id} className="rounded-lg bg-th-raised p-2 text-sm">
                <p className="text-xs text-th-muted">{fmt(m.sentAt)}{m.emailMembers ? " · + email" : ""}</p>
                <p className="line-clamp-3 whitespace-pre-wrap text-th-ink">{m.body}</p>
                <button type="button" className="mt-1 text-xs text-th-danger hover:underline"
                  onClick={async () => { if (confirm("Cancel this scheduled message?") && (await call(`${base}/messages/${m.id}`, { method: "DELETE" }))) router.refresh(); }}>
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex gap-1 rounded-lg border border-th-line bg-th-surface p-1">
        {tabBtn("members", `Members (${memberIds.length})`)}
        {tabBtn("auto", "Auto updates")}
        {tabBtn("settings", "Settings")}
      </div>

      {tab === "members" && channel.roomChannel && (
        <section className="space-y-2 rounded-xl border border-th-line bg-th-surface p-4">
          <p className="text-sm text-th-muted">This is a room group chat: it always has whoever lives in the room. Household members with their own login see it too.</p>
          <ul className="list-disc pl-5 text-sm text-th-ink">{memberNames.map((n) => <li key={n}>{n}</li>)}</ul>
          {memberNames.length === 0 && <p className="text-sm text-th-faint">No one lives in this room right now.</p>}
        </section>
      )}

      {tab === "members" && !channel.roomChannel && (
        <section className="space-y-3 rounded-xl border border-th-line bg-th-surface p-4">
          <p className="flex items-center gap-1.5 text-sm text-th-muted"><Users className="h-4 w-4" /> Tick who should be in this group.</p>
          <TenantPicker tenants={tenants} selected={selected} onChange={setSelected} />
          <Button onClick={saveMembers} disabled={!dirty}>Save members</Button>
        </section>
      )}

      {tab === "auto" && (
        <section className="space-y-4 rounded-xl border border-th-line bg-th-surface p-4">
          <p className="text-sm text-th-muted">Posted for you on a schedule, e.g. a rent reminder on the 1st of every month.</p>
          {schedules.length > 0 && (
            <ul className="space-y-2">
              {schedules.map((s) => (
                <li key={s.id} className={`rounded-lg border border-th-line p-2.5 text-sm ${s.active ? "" : "opacity-60"}`}>
                  <p className="flex items-center gap-1.5 text-xs font-medium text-th-ink"><Repeat className="h-3.5 w-3.5" />{s.rule}{s.emailMembers ? " · + email" : ""}</p>
                  <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-th-ink/90">{s.body}</p>
                  <p className="mt-1 text-xs text-th-muted">{s.active ? `Next: ${fmt(s.nextRunAt)}` : "Paused"}</p>
                  <div className="mt-1.5 flex gap-3 text-xs">
                    <button type="button" className="inline-flex items-center gap-1 text-th-accent hover:underline"
                      onClick={async () => { if (await call(`${base}/schedules/${s.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active: !s.active }) })) router.refresh(); }}>
                      {s.active ? <><Pause className="h-3 w-3" />Pause</> : <><Play className="h-3 w-3" />Resume</>}
                    </button>
                    <button type="button" className="inline-flex items-center gap-1 text-th-danger hover:underline"
                      onClick={async () => { if (confirm("Delete this automatic update?") && (await call(`${base}/schedules/${s.id}`, { method: "DELETE" }))) router.refresh(); }}>
                      <Trash2 className="h-3 w-3" />Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="space-y-3 border-t border-th-line pt-3">
            <p className="text-sm font-medium text-th-ink">New automatic update</p>
            <div className="flex flex-wrap gap-1.5">
              {TEMPLATES.map((t) => (
                <button key={t.label} type="button" onClick={() => setAuto({ ...auto, body: t.body })} className="rounded-full border border-th-line px-2.5 py-1 text-xs text-th-muted hover:bg-th-raised hover:text-th-ink">
                  {t.label}
                </button>
              ))}
            </div>
            <textarea value={auto.body} onChange={(e) => setAuto({ ...auto, body: e.target.value })} rows={3} maxLength={4000} aria-label="Automatic update message" placeholder="The message to post…"
              className="w-full rounded-lg border border-th-line bg-th-surface px-3 py-2 text-base text-th-ink focus:border-th-accent focus:outline-none sm:text-sm" />
            <div className="flex flex-wrap items-center gap-2 text-sm text-th-muted">
              <select aria-label="How often" className={selectClass} value={auto.frequency} onChange={(e) => setAuto({ ...auto, frequency: e.target.value })}>
                <option value="MONTHLY">Every month</option>
                <option value="WEEKLY">Every week</option>
              </select>
              {auto.frequency === "MONTHLY" ? (
                <select aria-label="Day of the month" className={selectClass} value={auto.dayOfMonth} onChange={(e) => setAuto({ ...auto, dayOfMonth: e.target.value })}>
                  {Array.from({ length: 28 }, (_, i) => <option key={i + 1} value={i + 1}>on the {ordinal(i + 1)}</option>)}
                  <option value="31">on the last day</option>
                </select>
              ) : (
                <select aria-label="Day of the week" className={selectClass} value={auto.dayOfWeek} onChange={(e) => setAuto({ ...auto, dayOfWeek: e.target.value })}>
                  {DAYS.map((d, i) => <option key={d} value={i}>on {d}</option>)}
                </select>
              )}
              <select aria-label="Time" className={selectClass} value={auto.hour} onChange={(e) => setAuto({ ...auto, hour: e.target.value })}>
                {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>at {h % 12 === 0 ? 12 : h % 12}:00 {h < 12 ? "AM" : "PM"}</option>)}
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm text-th-ink/90">
              <input type="checkbox" checked={auto.emailMembers} onChange={(e) => setAuto({ ...auto, emailMembers: e.target.checked })} />
              Also email everyone each time
            </label>
            <Button onClick={addSchedule}>Save automatic update</Button>
          </div>
        </section>
      )}

      {tab === "settings" && (
        <section className="space-y-4 rounded-xl border border-th-line bg-th-surface p-4">
          <div className="space-y-2">
            <Label htmlFor="cs-name">Name</Label>
            <Input id="cs-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="cs-desc">Description</Label>
            <Input id="cs-desc" value={description} maxLength={300} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm text-th-ink/90">
            <input type="checkbox" checked={tenantsCanPost} onChange={(e) => setTenantsCanPost(e.target.checked)} />
            Tenants can post (untick for announcements only)
          </label>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => saveSettings()}>Save</Button>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-th-line px-3 py-2 text-sm text-th-ink hover:bg-th-raised">
              <ImagePlus className="h-4 w-4" /> {channel.photoFileId ? "Change photo" : "Add photo"}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void saveSettings({}, f); e.target.value = ""; }} />
            </label>
            {channel.photoFileId && (
              <button type="button" onClick={() => saveSettings({ removePhoto: "true" })} className="text-sm text-th-muted hover:text-th-ink">Remove photo</button>
            )}
          </div>
          <div className="flex flex-wrap gap-2 border-t border-th-line pt-3">
            <Button variant="secondary" onClick={() => saveSettings({ archived: String(!channel.archived) })}>
              <Archive className="h-4 w-4" />{channel.archived ? "Unarchive" : "Archive"}
            </Button>
            <Button variant="ghost" className="text-th-danger hover:text-th-danger"
              onClick={async () => {
                if (!confirm(`Delete “${channel.name}” and all its messages for everyone? This can't be undone.`)) return;
                if (await call(base, { method: "DELETE" })) router.push("/dashboard/channels");
              }}>
              <Trash2 className="h-4 w-4" />Delete channel
            </Button>
          </div>
          <p className="text-xs text-th-faint">Archiving hides the group chat from tenants and stops automatic updates, but keeps the messages.</p>
        </section>
      )}
    </aside>
  );
}
