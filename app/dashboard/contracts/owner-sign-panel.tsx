"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SignaturePad } from "@/components/signature-pad";
import { toast } from "@/hooks/use-toast";

/**
 * "Sign & send to tenant": the owner draws a signature, which freezes the
 * contract and sends the tenant their signing link. `prepare` saves any
 * unsaved changes first and returns the contract id (null = stop).
 */
export function OwnerSignPanel({
  ownerName,
  tenantName,
  description,
  confirmText,
  disabled,
  busy,
  prepare,
}: {
  ownerName: string;
  tenantName?: string;
  description: string;
  confirmText: string;
  disabled?: boolean;
  busy?: boolean;
  prepare: () => Promise<string | null>;
}) {
  const router = useRouter();
  const [signature, setSignature] = useState<string | null>(null);
  const [signedName, setSignedName] = useState(ownerName);
  const [agree, setAgree] = useState(false);
  const [sending, setSending] = useState(false);

  async function signAndSend() {
    if (!signature) return toast({ title: "Please draw your signature", variant: "destructive" });
    if (!agree) return toast({ title: "Please tick the agreement box", variant: "destructive" });
    if (!confirm(confirmText)) return;
    setSending(true);
    try {
      const id = await prepare();
      if (!id) return;
      const res = await fetch(`/api/contracts/${id}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signature, signedName, agree }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Couldn't send");
      toast({
        title: "Signed and sent ✍️",
        description: data.emailed
          ? `${tenantName ?? "The tenant"} got an email with the signing link.`
          : data.hasEmail
          ? "The email failed — copy the signing link and send it another way."
          : "This tenant has no email. It's in their portal, and you can copy the signing link to send by SMS or Messenger.",
        variant: data.emailed ? "success" : "default",
      });
      router.refresh();
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Couldn't send", variant: "destructive" });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="rounded-xl border border-th-accent/30 bg-th-brand-soft p-5 space-y-4">
      <div>
        <h2 className="font-semibold text-th-ink">Sign &amp; send to tenant</h2>
        <p className="text-sm text-th-muted mt-1">{description}</p>
      </div>
      <SignaturePad onChange={setSignature} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="c-name">Your full name</Label>
          <Input id="c-name" value={signedName} onChange={(e) => setSignedName(e.target.value)} />
        </div>
      </div>
      <label className="flex items-start gap-2 text-sm text-th-ink/80">
        <input type="checkbox" className="mt-1" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        I agree that my electronic signature is the legal equivalent of my handwritten signature on this contract.
      </label>
      <Button onClick={signAndSend} disabled={sending || busy || disabled}><Send className="h-4 w-4" />{sending ? "Sending…" : "Sign & send"}</Button>
    </div>
  );
}
