"use client";
import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import Link from "next/link";
import { BackLink } from "@/components/back-link";

interface Unit { id: string; unitNumber: string; property: { name: string }; occupants?: string[] }

export default function NewTenantPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const defaultUnitId = searchParams.get("unitId") ?? "";
  const [loading, setLoading] = useState(false);
  const [units, setUnits] = useState<Unit[]>([]);
  const [loadedUnits, setLoadedUnits] = useState(false);
  const [form, setForm] = useState({
    name: "", email: "", phone: "", unitId: defaultUnitId,
    moveInDate: new Date().toISOString().split("T")[0],
    dueDay: "5",
    depositAmount: "", portalPin: "", emergencyContact: "", notes: "",
    sendLoginEmail: true,
  });

  useEffect(() => {
    fetch("/api/units").then(r => r.json()).then((u) => { setUnits(Array.isArray(u) ? u : []); setLoadedUnits(true); });
  }, []);

  // Auto-generate 6-digit PIN
  function generatePin() {
    setForm(f => ({ ...f, portalPin: String(Math.floor(100000 + Math.random() * 900000)) }));
  }

  async function handleSubmit(e: { preventDefault(): void }) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch("/api/tenants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          sendLoginEmail: form.sendLoginEmail && !!form.email.trim(),
          dueDay: form.dueDay ? parseInt(form.dueDay, 10) : undefined,
          depositAmount: form.depositAmount ? parseFloat(form.depositAmount) : null,
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message ?? "Failed");
      }
      const data = await res.json();
      const emailNote =
        data.loginEmail === "sent" ? `Login details emailed to ${form.email.trim()}.`
        : data.loginEmail === "failed" ? "The welcome email couldn't be sent. Give the tenant their phone number and PIN yourself."
        : "Give the tenant their phone number and PIN.";
      toast({
        title: "Tenant added!",
        description: `Portal PIN: ${form.portalPin}. ${emailNote}`,
        variant: data.loginEmail === "failed" ? "destructive" : "success",
      });
      router.push(`/dashboard/tenants/${data.id}`);
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <BackLink href="/dashboard/tenants" />
        <div>
          <h1 className="text-2xl font-bold text-th-ink">Add Tenant</h1>
          <p className="text-th-muted text-sm">Choose a room, enter the tenant’s details, then set up their portal login.</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="rounded-xl border border-th-line bg-th-surface p-6 space-y-5">
        <h2 className="text-base font-semibold text-th-ink">Room assignment</h2>
        <div className="space-y-2">
          <Label>Room or unit *</Label>
          <Select value={form.unitId} onValueChange={(v) => setForm({ ...form, unitId: v })}>
            <SelectTrigger><SelectValue placeholder="Select a unit" /></SelectTrigger>
            <SelectContent>
              {units.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.property.name} – Unit {u.unitNumber}{u.occupants?.length ? ` · has ${u.occupants.join(", ")}` : " · empty"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {loadedUnits && units.length === 0 && (
            <p className="text-sm text-th-muted">
              You have no units yet. <Link href="/dashboard/properties" className="font-medium text-th-brand hover:underline">Add a unit</Link> to a property first.
            </p>
          )}
          {(() => {
            const picked = units.find((u) => u.id === form.unitId);
            return picked?.occupants?.length ? (
              <p className="text-sm text-th-muted">
                Unit {picked.unitNumber} already has {picked.occupants.join(", ")}. The new tenant will share it with their own login and bills.
                If they&apos;re part of {picked.occupants[0]}&apos;s household instead, add them under Household on {picked.occupants[0]}&apos;s page.
              </p>
            ) : null;
          })()}
        </div>

        <h2 className="border-t border-th-line pt-4 text-base font-semibold text-th-ink">Tenant and rent details</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4" suppressHydrationWarning>
          <div className="space-y-2" suppressHydrationWarning>
            <Label htmlFor="name">Full Name *</Label>
            <Input id="name" placeholder="Juan dela Cruz" value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })} required suppressHydrationWarning />
          </div>
          <div className="space-y-2" suppressHydrationWarning>
            <Label htmlFor="phone">Phone Number *</Label>
            <Input id="phone" placeholder="09xx-xxx-xxxx" value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })} required suppressHydrationWarning />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="email">Email (optional)</Label>
            <Input id="email" type="email" placeholder="juan@email.com" value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <label className="flex items-start gap-2 pt-1 text-sm text-th-muted">
              <input type="checkbox" className="mt-0.5" checked={form.sendLoginEmail && !!form.email.trim()}
                disabled={!form.email.trim()}
                onChange={(e) => setForm({ ...form, sendLoginEmail: e.target.checked })} />
              <span>Email the tenant a welcome message with their portal login{!form.email.trim() && " (add an email first)"}</span>
            </label>
          </div>
          <div className="space-y-2">
            <Label htmlFor="moveInDate">Move-in Date *</Label>
            <Input id="moveInDate" type="date" value={form.moveInDate}
              onChange={(e) => setForm({ ...form, moveInDate: e.target.value })} required />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="dueDay">Rent Due Day *</Label>
            <Input id="dueDay" type="number" placeholder="5" value={form.dueDay}
              onChange={(e) => setForm({ ...form, dueDay: e.target.value })} min="1" max="28" required />
            <p className="text-xs text-th-faint">Day of the month rent is due (1–28)</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="depositAmount">Deposit amount (₱, optional)</Label>
            <Input id="depositAmount" type="number" placeholder="5000" value={form.depositAmount}
              onChange={(e) => setForm({ ...form, depositAmount: e.target.value })} min="0" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="portalPin">Portal PIN *</Label>
            <div className="flex gap-2">
              <Input id="portalPin" placeholder="6-digit PIN" value={form.portalPin}
                onChange={(e) => setForm({ ...form, portalPin: e.target.value })} required maxLength={6} />
              <Button type="button" variant="secondary" onClick={generatePin} className="shrink-0">Generate</Button>
            </div>
            <p className="text-xs text-th-muted">The tenant uses this PIN to access their bills. Generate one if needed.</p>
          </div>
        </div>

        <details className="rounded-lg border border-th-line p-3">
          <summary className="cursor-pointer text-sm font-medium text-th-ink">Additional details (optional)</summary>
          <div className="mt-3 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="emergencyContact">Emergency Contact (optional)</Label>
          <Input id="emergencyContact" placeholder="Name – 09xx..." value={form.emergencyContact}
            onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="notes">Notes (optional)</Label>
          <Textarea id="notes" placeholder="Any notes about this tenant..." value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} />
        </div>

          </div>
        </details>

        <div className="flex gap-3 pt-2">
          <Button type="submit" disabled={loading || !form.unitId}>{loading ? "Adding..." : "Add Tenant"}</Button>
          <Link href="/dashboard/tenants"><Button type="button" variant="outline">Cancel</Button></Link>
        </div>
      </form>
    </div>
  );
}

