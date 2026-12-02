import { FileLink, Money, Pill } from "@/components/collections/bits";
import { VecoReceiptForm } from "@/components/collections/tenant-forms";
import type { Actor } from "@/lib/collections/actor";
import { addMonths, formatMonth, monthOf } from "@/lib/collections/calendar";
import { tenantElectricReceipts } from "@/lib/collections/veco";

/** Tenants who pay their own electric bill upload each month's receipt here. */
export async function ElectricReceipts({ actor }: { actor: Actor }) {
  const v = await tenantElectricReceipts(actor);
  if (!v) return null;
  const months = Array.from({ length: 6 }, (_, i) => addMonths(monthOf(v.today), -i)).map((m) => ({ value: m, label: formatMonth(m) }));
  return (
    <section id="electric" className="mx-auto max-w-lg space-y-2">
      <h2 className="text-sm font-semibold text-th-ink">{v.provider} electricity receipts</h2>
      {v.missing.length > 0 && (
        <p className="rounded-xl border border-th-due/40 bg-th-due-soft p-3 text-sm text-th-due">
          Please upload your {v.provider} receipt for {v.missing.map(formatMonth).join(", ")}.
        </p>
      )}
      <p className="text-xs text-th-muted">
        You pay {v.provider} directly{v.accountNumber ? ` (account ${v.accountNumber})` : ""}. Upload each month&apos;s receipt here — it doesn&apos;t change your rent.
      </p>
      <VecoReceiptForm provider={v.provider} months={months} defaultMonth={v.missing[0] ?? months[1]?.value ?? months[0].value} />
      {v.receipts.map((r) => (
        <div key={r.id} className="flex items-center justify-between gap-3 rounded-lg border border-th-line bg-th-surface px-4 py-3 text-sm">
          <span className="text-th-ink">{formatMonth(r.billingMonth)}{r.amountCentavos != null && <> · <Money c={r.amountCentavos} /></>}</span>
          <span className="flex items-center gap-2"><Pill status={r.status} /><FileLink id={r.fileId} label="View" /></span>
        </div>
      ))}
    </section>
  );
}
