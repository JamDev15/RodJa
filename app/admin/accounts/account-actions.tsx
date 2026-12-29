"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { CustomPlanDialog } from "./custom-plan-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
  DialogClose,
} from "@/components/ui/dialog";

interface Props {
  accountId: string;
  accountName: string;
  accountEmail: string;
  isActive: boolean;
  lifetimeAccess: boolean;
  advancedBilling?: boolean;
  statementBillingVisible?: boolean;
  activeStatementBilling?: boolean;
}

export function AccountActions({ accountId, accountName, accountEmail, isActive, lifetimeAccess, advancedBilling = false, statementBillingVisible, activeStatementBilling }: Props) {
  const [emailOpen, setEmailOpen] = useState(false);
  const [newEmail, setNewEmail] = useState("");

  async function handleEmail() {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/accounts/${accountId}/email`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: newEmail }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Couldn't change the email");
      toast({ title: `${accountName} now signs in with ${data.email}`, variant: "success" });
      setEmailOpen(false);
      window.location.reload();
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Something went wrong", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }
  const [loading, setLoading] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [confirmName, setConfirmName] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [grantOpen, setGrantOpen] = useState(false);
  const [months, setMonths] = useState("1");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");

  const [cloneOpen, setCloneOpen] = useState(false);
  const [clone, setClone] = useState({ name: "", ownerName: "", email: "", password: "", copyProperties: true, lifetimeAccess: true });

  async function handleClone() {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/accounts/${accountId}/clone`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(clone) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Couldn't create the account");
      toast({ title: `Created ${data.account.name}`, description: `Sign in with ${data.account.email}. ${data.copied.properties} propert${data.copied.properties === 1 ? "y" : "ies"} and ${data.copied.units} rooms copied.`, variant: "success" });
      setCloneOpen(false);
      window.location.href = `/admin/accounts/${data.account.id}`;
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Something went wrong", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  async function handleGrant() {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/accounts/${accountId}/grant`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ months: Number(months), amount: Number(amount || 0), note }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Failed");
      const until = new Date(data.paidUntil).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });
      toast({ title: `${accountName} has access until ${until}`, variant: "success" });
      setGrantOpen(false);
      window.location.reload();
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Something went wrong", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  async function update(body: Record<string, boolean>, successMessage: string, variant: "success" | "destructive") {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/accounts/${accountId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) { const data = await res.json().catch(() => ({})); throw new Error(data.error || "Failed"); }
      toast({ title: successMessage, variant });
      window.location.reload();
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Something went wrong", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete() {
    setDeleteLoading(true);
    try {
      const res = await fetch(`/api/admin/accounts/${accountId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed");
      toast({ title: "Account permanently deleted", variant: "destructive" });
      window.location.reload();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setDeleteLoading(false);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        variant={isActive ? "destructive" : "success"}
        onClick={() => update({ isActive: !isActive }, isActive ? "Account suspended" : "Account activated", isActive ? "destructive" : "success")}
        disabled={loading}
      >
        {isActive ? "Suspend" : "Activate"}
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() => update({ lifetimeAccess: !lifetimeAccess }, lifetimeAccess ? "Lifetime access revoked" : "Lifetime access granted", "success")}
        disabled={loading}
      >
        {lifetimeAccess ? "Revoke Lifetime" : "Grant Lifetime"}
      </Button>

      <Button
        size="sm"
        variant="outline"
        onClick={() => update({ advancedBilling: !advancedBilling }, advancedBilling ? "Advanced billing rules turned off" : "Advanced billing rules turned on", "success")}
        disabled={loading}
        title="Assigned 15th/30th billing days, scheduled release, reminders, water allowances, automatic payment acceptance, commission report"
      >
        {advancedBilling ? "Turn off advanced billing" : "Turn on advanced billing"}
      </Button>

      {statementBillingVisible !== undefined && <Button
        size="sm"
        variant="outline"
        onClick={() => update({ statementBillingVisible: !statementBillingVisible }, statementBillingVisible ? "Statements & billing hidden" : "Statements & billing visible", "success")}
        disabled={loading || (statementBillingVisible && activeStatementBilling)}
        title={activeStatementBilling ? "Active statement billing must be reconciled before hiding" : "Only changes menu visibility; does not change billing rules or records"}
      >
        {statementBillingVisible ? "Hide statements & billing" : "Show statements & billing"}
      </Button>}

      <CustomPlanDialog accountId={accountId} accountName={accountName} />

      <Dialog open={cloneOpen} onOpenChange={setCloneOpen}>
        <DialogTrigger asChild>
          <Button size="sm" variant="outline">New account with same features</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New account like {accountName}</DialogTitle>
            <DialogDescription>
              Copies the plan, advanced billing rules, feature switches and checklist templates. Tenants, payments, statements, readings, files and staff logins are never copied.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor={`c-name-${accountId}`}>Business name</Label><Input id={`c-name-${accountId}`} value={clone.name} onChange={(e) => setClone({ ...clone, name: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor={`c-owner-${accountId}`}>Owner name</Label><Input id={`c-owner-${accountId}`} value={clone.ownerName} onChange={(e) => setClone({ ...clone, ownerName: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor={`c-email-${accountId}`}>Login email</Label><Input id={`c-email-${accountId}`} type="email" autoComplete="off" value={clone.email} onChange={(e) => setClone({ ...clone, email: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor={`c-pw-${accountId}`}>Temporary password (8+)</Label><Input id={`c-pw-${accountId}`} type="text" autoComplete="off" value={clone.password} onChange={(e) => setClone({ ...clone, password: e.target.value })} /></div>
            <label className="flex items-center gap-2 text-sm text-th-ink sm:col-span-2"><input type="checkbox" checked={clone.copyProperties} onChange={(e) => setClone({ ...clone, copyProperties: e.target.checked })} /> Copy properties, rooms and billing setup (rooms start vacant)</label>
            <label className="flex items-center gap-2 text-sm text-th-ink sm:col-span-2"><input type="checkbox" checked={clone.lifetimeAccess} onChange={(e) => setClone({ ...clone, lifetimeAccess: e.target.checked })} /> Lifetime access (no subscription billing)</label>
          </div>
          <div className="flex justify-end gap-2 pt-4">
            <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>
            <Button type="button" disabled={loading || !clone.email.includes("@") || clone.password.length < 8 || !clone.name.trim() || !clone.ownerName.trim()} onClick={handleClone}>{loading ? "Creating..." : "Create account"}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={emailOpen} onOpenChange={(o) => { setEmailOpen(o); if (o) setNewEmail(""); }}>
        <DialogTrigger asChild>
          <Button size="sm" variant="outline">Change email</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change login email for {accountName}</DialogTitle>
            <DialogDescription>
              They&apos;ll sign in with the new email (same password), and every TenantHub email goes there from now on. All their data stays as it is.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-th-muted">Current: <span className="font-medium text-th-ink">{accountEmail}</span></p>
            <div className="space-y-2">
              <Label htmlFor={`email-${accountId}`}>New email</Label>
              <Input id={`email-${accountId}`} type="email" autoComplete="off" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="name@gmail.com" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-4">
            <DialogClose asChild>
              <Button type="button" variant="outline">Cancel</Button>
            </DialogClose>
            <Button type="button" disabled={loading || !newEmail.includes("@")} onClick={handleEmail}>{loading ? "Saving..." : "Change email"}</Button>
          </div>
        </DialogContent>
      </Dialog>

      {!lifetimeAccess && (
        <Dialog open={grantOpen} onOpenChange={setGrantOpen}>
          <DialogTrigger asChild>
            <Button size="sm" variant="outline">Grant access</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Grant access to {accountName}</DialogTitle>
              <DialogDescription>
                For a payment you received outside the app (GCash, bank, cash). The account is reactivated and marked paid for these months, then billed as usual after that.
              </DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="grant-months">How long</Label>
                <select id="grant-months" value={months} onChange={(e) => setMonths(e.target.value)} className="h-10 w-full rounded-lg border border-th-line bg-th-surface px-3 text-sm text-th-ink">
                  {[1, 2, 3, 6, 12].map((m) => (
                    <option key={m} value={m}>{m} month{m > 1 ? "s" : ""}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="grant-amount">Amount received (₱)</Label>
                <Input id="grant-amount" type="number" min={0} step="0.01" inputMode="decimal" placeholder="e.g. 500" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="grant-note">Note (optional)</Label>
                <Input id="grant-note" maxLength={120} placeholder="e.g. GCash deposit, ref 1234" value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-4">
              <DialogClose asChild>
                <Button type="button" variant="outline">Cancel</Button>
              </DialogClose>
              <Button type="button" variant="success" disabled={loading || amount === ""} onClick={handleGrant}>
                {loading ? "Saving..." : `Grant ${months} month${months === "1" ? "" : "s"}`}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) setConfirmName(""); }}>
        <DialogTrigger asChild>
          <Button size="sm" variant="destructive">Delete</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {accountName}?</DialogTitle>
            <DialogDescription>
              This permanently removes the account and everything tied to it — properties, units, tenants,
              payment history, and billing records. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="confirmName">Type <span className="font-semibold text-th-ink">{accountName}</span> to confirm</Label>
            <Input id="confirmName" value={confirmName} onChange={(e) => setConfirmName(e.target.value)} autoComplete="off" />
          </div>
          <div className="flex justify-end gap-2 pt-4">
            <DialogClose asChild>
              <Button type="button" variant="outline">Cancel</Button>
            </DialogClose>
            <Button
              type="button"
              variant="destructive"
              disabled={confirmName !== accountName || deleteLoading}
              onClick={handleDelete}
            >
              {deleteLoading ? "Deleting..." : "Permanently Delete"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
