"use client";
import { useState } from "react";
import { Check, Copy, Download, QrCode, X } from "lucide-react";
import type { PaymentMethodView } from "@/lib/payment-methods";
import { MethodBadge } from "./payment-method-logo";

/**
 * Tenant view: every way to pay, with the account name and number (tap to
 * copy) and the QR code (tap to enlarge, or save it to scan from the GCash /
 * Maya / bank app).
 */
export function PaymentMethodsList({ methods, compact = false }: { methods: PaymentMethodView[]; compact?: boolean }) {
  const [copied, setCopied] = useState<string | null>(null);
  const [zoom, setZoom] = useState<PaymentMethodView | null>(null);

  if (methods.length === 0) {
    return <p className="text-sm text-th-muted">Your landlord hasn&apos;t added payment details yet. Ask them how to pay.</p>;
  }

  async function copy(m: PaymentMethodView) {
    try {
      await navigator.clipboard.writeText(m.accountNumber.replace(/\s+/g, ""));
      setCopied(m.id);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      // Clipboard blocked: the number is on screen to type in.
    }
  }

  return (
    <>
      <ul className={compact ? "space-y-2" : "space-y-3"}>
        {methods.map((m) => (
          <li key={m.id} className="flex gap-3 rounded-xl border border-th-line bg-th-surface p-3">
            {m.qrFileId && !compact && (
              <button type="button" onClick={() => setZoom(m)} className="shrink-0 overflow-hidden rounded-lg border border-th-line bg-white" aria-label={`Show ${m.label} QR code`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/files/${m.qrFileId}`} alt={`${m.label} QR code`} className="h-24 w-24 object-contain" />
              </button>
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <MethodBadge type={m.type} label={m.label} />
              <p className="truncate text-sm font-medium text-th-ink">{m.accountName}</p>
              <button type="button" onClick={() => copy(m)} className="flex max-w-full items-center gap-1.5 font-mono text-sm text-th-ink hover:text-th-accent" aria-label={`Copy ${m.label} number`}>
                <span className="truncate">{m.accountNumber}</span>
                {copied === m.id ? <Check className="h-3.5 w-3.5 shrink-0 text-th-paid" /> : <Copy className="h-3.5 w-3.5 shrink-0 text-th-faint" />}
              </button>
              {m.instructions && <p className="text-xs text-th-muted">{m.instructions}</p>}
              {m.qrFileId && compact && (
                <button type="button" onClick={() => setZoom(m)} className="inline-flex items-center gap-1 text-xs font-medium text-th-accent">
                  <QrCode className="h-3.5 w-3.5" /> Show QR code
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {zoom?.qrFileId && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label={`${zoom.label} QR code`} onClick={() => setZoom(null)}>
          <div className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-4 text-center text-gray-900" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <MethodBadge type={zoom.type} label={zoom.label} />
              <button type="button" onClick={() => setZoom(null)} aria-label="Close" className="text-gray-500"><X className="h-5 w-5" /></button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/files/${zoom.qrFileId}`} alt={`${zoom.label} QR code`} className="mx-auto w-full max-w-xs object-contain" />
            <p className="text-sm font-medium">{zoom.accountName}</p>
            <p className="font-mono text-sm">{zoom.accountNumber}</p>
            <a href={`/api/files/${zoom.qrFileId}`} download={`${zoom.label}-QR.png`} className="inline-flex items-center gap-1.5 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white">
              <Download className="h-4 w-4" /> Save QR to scan in your app
            </a>
            <p className="text-xs text-gray-500">Open {zoom.type === "BANK" ? "your bank app" : zoom.label}, choose Scan QR or Upload QR, and pick the saved image.</p>
          </div>
        </div>
      )}
    </>
  );
}
