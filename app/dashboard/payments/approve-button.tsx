"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/utils";
import type { PayKind } from "@/lib/payment-bills";
import { CheckCircle, XCircle, Eye, FileText } from "lucide-react";

const isPdf = (u: string) => /\.pdf($|\?)|[?&]pdf\b/i.test(u);
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

interface Props {
  paymentId: string;
  proofUrl: string | null;
  tenantName: string;
  amount: number;
  lines: { kind: PayKind; label: string; amount: number }[];
}

export function ApprovePaymentButton({ paymentId, proofUrl, tenantName, amount, lines }: Props) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [showReject, setShowReject] = useState(false);
  const [broken, setBroken] = useState(false);
  const [chosen, setChosen] = useState<PayKind[]>(lines.map((l) => l.kind));
  const picked = lines.filter((l) => chosen.includes(l.kind));
  const pickedTotal = picked.reduce((s, l) => s + l.amount, 0);
  const some = picked.length > 0 && picked.length < lines.length;

  async function handleAction(action: "approve" | "reject") {
    setLoading(true);
    try {
      const res = await fetch(`/api/payments/${paymentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, rejectedReason: rejectReason, ...(some ? { kinds: chosen } : {}) }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (res.status === 409) {
          toast({ title: data.error ?? "This payment was already updated", variant: "destructive" });
          window.location.reload();
          return;
        }
        throw new Error("Failed");
      }
      toast({
        title: `${some ? picked.map((l) => l.label).join(", ") : "Payment"} ${action === "approve" ? "approved" : "rejected"}`,
        description: some ? "The other bills are still waiting for your decision." : undefined,
        variant: action === "approve" ? "success" : "destructive",
      });
      setOpen(false);
      window.location.reload();
    } catch {
      toast({ title: "Something went wrong", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="default">
          <Eye className="h-3.5 w-3.5 mr-1" />Review
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Review Payment Proof</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-th-muted">Tenant:</span>
            <span className="text-th-ink font-medium">{tenantName}</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-th-muted">Amount:</span>
            <span className="text-th-ink font-bold text-lg">{formatCurrency(amount)}</span>
          </div>

          {lines.length > 1 && (
            <fieldset className="space-y-2 rounded-lg border border-th-line p-3">
              <legend className="px-1 text-sm font-medium text-th-ink">Bills in this payment</legend>
              {lines.map((l) => (
                <label key={l.kind} className="flex items-center gap-2 text-sm text-th-ink">
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={chosen.includes(l.kind)}
                    onChange={(e) => setChosen((c) => (e.target.checked ? [...c, l.kind] : c.filter((k) => k !== l.kind)))}
                  />
                  <span className="flex-1">{l.label}</span>
                  <span className="tabular-nums">{formatCurrency(l.amount)}</span>
                </label>
              ))}
              <p className="text-xs text-th-muted">Approve or Reject applies to the ticked bills. Unticked bills stay waiting, so you can decide them separately.</p>
            </fieldset>
          )}

          {proofUrl && isPdf(proofUrl) ? (
            <a href={proofUrl} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 rounded-lg border border-th-line bg-th-surface p-6 text-sm font-medium text-th-accent hover:underline">
              <FileText className="h-4 w-4" /> Open proof of payment (PDF)
            </a>
          ) : proofUrl && !broken ? (
            <div className="space-y-2">
              <p className="text-sm text-th-muted">Payment proof (tap to open full size):</p>
              <a href={proofUrl} target="_blank" rel="noopener noreferrer">
                <img
                  src={proofUrl}
                  alt="Payment proof"
                  onError={() => setBroken(true)}
                  className="w-full rounded-lg border border-th-line max-h-[60vh] object-contain bg-black/20"
                />
              </a>
            </div>
          ) : proofUrl ? (
            <div className="rounded-lg border border-th-line bg-th-surface p-6 text-center text-sm text-th-faint">
              The proof image couldn&apos;t be loaded. <a href={proofUrl} target="_blank" rel="noopener noreferrer" className="text-th-accent underline">Try opening it</a>, or ask the tenant to send it again.
            </div>
          ) : (
            <div className="rounded-lg border border-th-line bg-th-surface p-6 text-center text-th-faint text-sm">
              No proof image uploaded
            </div>
          )}

          {showReject && (
            <div className="space-y-1.5">
              <Label>Rejection Reason</Label>
              <Textarea
                placeholder="Explain why this payment is rejected..."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                rows={2}
              />
            </div>
          )}

          <div className="flex gap-2 pt-2">
            {!showReject ? (
              <>
                <Button
                  className="flex-1"
                  variant="success"
                  onClick={() => handleAction("approve")}
                  disabled={loading || picked.length === 0}
                >
                  <CheckCircle className="h-4 w-4 mr-1" />
                  {some ? `Approve ${formatCurrency(pickedTotal)}` : "Approve"}
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => setShowReject(true)}
                  disabled={loading || picked.length === 0}
                >
                  <XCircle className="h-4 w-4 mr-1" />
                  Reject
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="destructive"
                  onClick={() => handleAction("reject")}
                  disabled={loading || !rejectReason}
                >
                  Confirm Rejection
                </Button>
                <Button variant="outline" onClick={() => setShowReject(false)}>Cancel</Button>
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
