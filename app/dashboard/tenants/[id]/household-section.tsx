"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Mail, MessageSquare, Plus, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";

export interface HouseholdMember {
  id: string;
  name: string;
  relationship: string | null;
  phone: string | null;
  email: string | null;
  portalEnabled: boolean;
  notifyEmail: boolean;
  notifySms: boolean;
  lastLoginAt: string | null;
}

async function call(url: string, method: string, body: unknown): Promise<Record<string, unknown> | null> {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    toast({ title: data.error ?? "Something went wrong", variant: "destructive" });
    return null;
  }
  return data;
}

function randomPin() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return String(a[0] % 1_000_000).padStart(6, "0");
}

/** Owner: people sharing the room, their own portal logins and reminder copies. */
export function HouseholdSection({ tenantId, tenantName, members, maxMembers }: { tenantId: string; tenantName: string; members: HouseholdMember[]; maxMembers: number }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const blank = () => ({ name: "", relationship: "", phone: "", email: "", login: true, pin: randomPin(), notifyEmail: true, notifySms: false, sendLogin: true });
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [loginFor, setLoginFor] = useState<HouseholdMember | null>(null);

  async function add() {
    if (!form.name.trim()) return toast({ title: "Enter their name", variant: "destructive" });
    if (form.login && !form.phone.trim()) return toast({ title: "Enter their mobile number — they log in with it", variant: "destructive" });
    if (form.login && !/^\d{4,12}$/.test(form.pin)) return toast({ title: "The login code must be 4–12 digits", variant: "destructive" });
    setBusy(true);
    try {
      const res = await call(`/api/tenants/${tenantId}/household`, "POST", { name: form.name, relationship: form.relationship, phone: form.phone, email: form.email });
      if (!res) return;
      if (!form.login) {
        toast({ title: `${form.name} added`, variant: "success" });
      } else {
        // Same as giving a tenant their login: phone + code, reminders, and the login sent to them.
        const on = await call(`/api/household/${res.id}`, "PATCH", {
          action: "portal_on", phone: form.phone, email: form.email, pin: form.pin,
          notifyEmail: form.notifyEmail && !!form.email.trim(), notifySms: form.notifySms, sendLogin: form.sendLogin,
        });
        if (!on) {
          toast({ title: `${form.name} added, but their login wasn't turned on`, description: "Use “Give portal login” on their row to try again.", variant: "destructive" });
        } else {
          const how = [on.emailed ? "emailed" : null, on.texted ? "texted" : null].filter(Boolean).join(" and ");
          toast({ title: `${form.name} added and can log in`, description: how ? `Login ${how} to them.` : `Give ${form.name} their login code: ${form.pin}`, variant: "success" });
        }
      }
      setAdding(false);
      setForm(blank());
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-th-line bg-th-surface p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-th-ink">Household &amp; portal logins</h2>
          <p className="text-xs text-th-faint mt-0.5">
            People sharing the room with {tenantName}. Give them their own login to see bills, pay, request repairs and chat, and choose who gets reminders.
          </p>
        </div>
        {!adding && members.length < maxMembers && (
          <Button variant="secondary" onClick={() => setAdding(true)}><Plus className="h-4 w-4" />Add person</Button>
        )}
      </div>

      {adding && (
        <div className="grid grid-cols-1 gap-3 rounded-lg border border-th-line bg-th-raised p-3 sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor="hh-name">Name</Label><Input id="hh-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="hh-rel">Relationship</Label><Input id="hh-rel" value={form.relationship} placeholder="e.g. sister, roommate" onChange={(e) => setForm({ ...form, relationship: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="hh-phone">Mobile number</Label><Input id="hh-phone" inputMode="tel" value={form.phone} placeholder="09xx xxx xxxx" onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="hh-email">Email (optional)</Label><Input id="hh-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          <label className="flex items-center gap-2 text-sm font-medium text-th-ink sm:col-span-2">
            <input type="checkbox" checked={form.login} onChange={(e) => setForm({ ...form, login: e.target.checked })} />
            Give them their own tenant portal login
          </label>
          {form.login && (
            <div className="grid grid-cols-1 gap-3 rounded-lg border border-th-line bg-th-surface p-3 sm:col-span-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="hh-pin">Login code (PIN)</Label>
                <div className="flex gap-2">
                  <Input id="hh-pin" inputMode="numeric" value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, "").slice(0, 12) })} placeholder="4–12 digits" />
                  <Button type="button" variant="secondary" onClick={() => setForm({ ...form, pin: randomPin() })}>Generate</Button>
                </div>
                <p className="text-xs text-th-faint">They log in with their mobile number and this code.</p>
              </div>
              <fieldset className="space-y-1.5">
                <legend className="text-sm font-medium text-th-ink">Reminders and notifications by</legend>
                <label className="flex items-center gap-2 text-sm text-th-ink/90"><input type="checkbox" checked={form.notifyEmail} onChange={(e) => setForm({ ...form, notifyEmail: e.target.checked })} /><Mail className="h-3.5 w-3.5 text-th-muted" />Email{!form.email.trim() && <span className="text-xs text-th-faint">(add an email)</span>}</label>
                <label className="flex items-center gap-2 text-sm text-th-ink/90"><input type="checkbox" checked={form.notifySms} onChange={(e) => setForm({ ...form, notifySms: e.target.checked })} /><MessageSquare className="h-3.5 w-3.5 text-th-muted" />SMS <span className="text-xs text-th-faint">(uses your SMS credits)</span></label>
              </fieldset>
              <label className="flex items-center gap-2 text-sm text-th-ink/90 sm:col-span-2">
                <input type="checkbox" checked={form.sendLogin} onChange={(e) => setForm({ ...form, sendLogin: e.target.checked })} />
                Send their login now (by email, or SMS if there&apos;s no email)
              </label>
              <p className="text-xs text-th-faint sm:col-span-2">
                Same portal as {tenantName}: bills, payments, repairs, notices, and {tenantName}&apos;s chat channels, where they post under their own name.
              </p>
            </div>
          )}
          <div className="flex gap-2 sm:col-span-2">
            <Button onClick={add} disabled={busy}>{busy ? "Adding…" : "Add"}</Button>
            <Button variant="ghost" onClick={() => setAdding(false)}>Cancel</Button>
          </div>
        </div>
      )}

      {members.length === 0 && !adding ? (
        <p className="text-sm text-th-muted">No one else is listed for this room.</p>
      ) : (
        <ul className="divide-y divide-th-line">
          {members.map((m) => (
            <li key={m.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-th-raised text-th-muted"><UserRound className="h-4 w-4" /></div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-th-ink">
                    {m.name}{m.relationship ? <span className="font-normal text-th-muted"> · {m.relationship}</span> : null}
                  </p>
                  <p className="truncate text-xs text-th-muted">
                    {[m.phone, m.email].filter(Boolean).join(" · ") || "No contact details"}
                  </p>
                  <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs">
                    {m.portalEnabled ? (
                      <span className="text-th-paid">Portal login on{m.lastLoginAt ? ` · last in ${new Date(m.lastLoginAt).toLocaleDateString("en-PH")}` : " · not used yet"}</span>
                    ) : (
                      <span className="text-th-faint">No portal login</span>
                    )}
                    {m.portalEnabled && (
                      <span className="text-th-muted">
                        Reminders: {[m.notifyEmail && m.email ? "email" : null, m.notifySms ? "SMS" : null].filter(Boolean).join(" + ") || "portal only"}
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => setLoginFor(m)}>
                  <KeyRound className="h-4 w-4" />{m.portalEnabled ? "Login & reminders" : "Give portal login"}
                </Button>
                {m.portalEnabled && (
                  <Button variant="ghost" onClick={async () => { if (confirm(`Turn off ${m.name}'s portal login?`) && (await call(`/api/household/${m.id}`, "PATCH", { action: "portal_off" }))) router.refresh(); }}>
                    Turn off
                  </Button>
                )}
                <Button variant="ghost" className="text-th-muted" onClick={async () => {
                  if (!confirm(`Mark ${m.name} as moved out? Their login stops working.`)) return;
                  const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
                  if (await call(`/api/household/${m.id}`, "PATCH", { action: "moved_out", movedOutOn: today })) router.refresh();
                }}>Moved out</Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {loginFor && <LoginDialog member={loginFor} onClose={() => setLoginFor(null)} onSaved={() => { setLoginFor(null); router.refresh(); }} />}
    </div>
  );
}

function LoginDialog({ member, onClose, onSaved }: { member: HouseholdMember; onClose: () => void; onSaved: () => void }) {
  const [phone, setPhone] = useState(member.phone ?? "");
  const [email, setEmail] = useState(member.email ?? "");
  const [pin, setPin] = useState(member.portalEnabled ? "" : randomPin());
  const [notifyEmail, setNotifyEmail] = useState(member.notifyEmail);
  const [notifySms, setNotifySms] = useState(member.notifySms);
  const [sendLogin, setSendLogin] = useState(true);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    const res = await call(`/api/household/${member.id}`, "PATCH", { action: "portal_on", phone, email, pin: pin || undefined, notifyEmail, notifySms, sendLogin });
    setBusy(false);
    if (!res) return;
    const how = [res.emailed ? "emailed" : null, res.texted ? "texted" : null].filter(Boolean).join(" and ");
    toast({
      title: member.portalEnabled ? "Saved" : `${member.name} can now log in`,
      description: pin ? (how ? `Login ${how} to ${member.name}.` : `Give ${member.name} their PIN: ${pin}`) : undefined,
      variant: "success",
    });
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={`Portal login for ${member.name}`}>
      <div className="w-full max-w-md space-y-4 rounded-t-2xl bg-th-surface p-5 sm:rounded-2xl">
        <div className="flex items-start justify-between">
          <div>
            <h3 className="font-semibold text-th-ink">Portal login for {member.name}</h3>
            <p className="text-xs text-th-muted">Same access as the tenant: bills, payments, repairs, notices and chat.</p>
          </div>
          <button type="button" onClick={onClose} className="text-th-muted hover:text-th-ink" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-1"><Label htmlFor="pl-phone">Mobile number (they log in with this)</Label><Input id="pl-phone" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="pl-email">Email</Label><Input id="pl-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="optional" /></div>
        <div className="space-y-1">
          <Label htmlFor="pl-pin">{member.portalEnabled ? "New PIN (leave empty to keep the current one)" : "PIN"}</Label>
          <div className="flex gap-2">
            <Input id="pl-pin" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 12))} placeholder={member.portalEnabled ? "unchanged" : "4–12 digits"} />
            <Button variant="secondary" onClick={() => setPin(randomPin())}>New</Button>
          </div>
        </div>
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium text-th-ink">Send them bill reminders and other reminders by</legend>
          <label className="flex items-center gap-2 text-sm text-th-ink/90"><input type="checkbox" checked={notifyEmail} onChange={(e) => setNotifyEmail(e.target.checked)} /><Mail className="h-3.5 w-3.5 text-th-muted" />Email{!email && <span className="text-xs text-th-faint">(add an email)</span>}</label>
          <label className="flex items-center gap-2 text-sm text-th-ink/90"><input type="checkbox" checked={notifySms} onChange={(e) => setNotifySms(e.target.checked)} /><MessageSquare className="h-3.5 w-3.5 text-th-muted" />SMS <span className="text-xs text-th-faint">(uses your SMS credits)</span></label>
          <p className="text-xs text-th-faint">They always see reminders, notices and chats in the portal.</p>
        </fieldset>
        {pin && (
          <label className="flex items-center gap-2 text-sm text-th-ink/90">
            <input type="checkbox" checked={sendLogin} onChange={(e) => setSendLogin(e.target.checked)} />
            Send them their login now (email, or SMS if no email)
          </label>
        )}
        <div className="flex gap-2">
          <Button onClick={save} disabled={busy}>{busy ? "Saving…" : member.portalEnabled ? "Save" : "Turn on login"}</Button>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
        </div>
      </div>
    </div>
  );
}
