"use client";
import { PasswordInput } from "@/components/ui/password-input";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";

export function AdminSettingsForm() {
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ currentPassword: "", newPassword: "" });

  async function handleSubmit(e: { preventDefault(): void }) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch("/api/admin/settings/password", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed");
      toast({ title: "Password updated", variant: "success" });
      setForm({ currentPassword: "", newPassword: "" });
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-xl border border-th-line bg-th-surface p-6 space-y-4 max-w-md">
      <div className="space-y-2">
        <Label htmlFor="currentPassword">Current Password</Label>
        <PasswordInput id="currentPassword" value={form.currentPassword}
          onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="newPassword">New Password</Label>
        <PasswordInput id="newPassword" placeholder="At least 8 characters" value={form.newPassword}
          onChange={(e) => setForm({ ...form, newPassword: e.target.value })} required minLength={8} />
      </div>
      <Button type="submit" disabled={loading}>{loading ? "Updating..." : "Update Password"}</Button>
    </form>
  );
}
