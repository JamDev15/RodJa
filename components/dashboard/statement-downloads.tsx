import { Download } from "lucide-react";
import { SendStatementButton } from "@/app/dashboard/tenant-reports/send-statement-button";

const FORMATS = [
  { format: "pdf", label: "PDF statement" },
  { format: "xlsx", label: "Excel, all records" },
  { format: "zip", label: "Full backup with files" },
];

/** Download a tenant's statement of account, all their records, or a backup with every file. */
export function StatementDownloads({ tenantId, tenantName, email }: { tenantId: string; tenantName?: string; email?: string | null }) {
  return (
    <section id="statement-of-account" className="rounded-xl border border-th-line bg-th-surface p-5">
      <h2 className="font-semibold text-th-ink">Statement of account</h2>
      <p className="mt-1 text-sm text-th-muted">
        Start date, monthly bills, payments, meter readings, move-in and move-out, contracts, repairs and messages since the tenant moved in.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {FORMATS.map((f) => (
          <a key={f.format} href={`/api/tenants/${tenantId}/statement?format=${f.format}`} download
            className="inline-flex items-center gap-1.5 rounded-lg border border-th-line px-3 py-2 text-sm font-medium text-th-ink hover:bg-th-raised">
            <Download className="h-4 w-4" /> {f.label}
          </a>
        ))}
        {tenantName !== undefined && <SendStatementButton tenantId={tenantId} tenantName={tenantName} email={email ?? null} />}
      </div>
      <p className="mt-2 text-xs text-th-faint">The full backup is a ZIP with signed contracts, payment proofs, IDs and photos. Keep it private.</p>
    </section>
  );
}

/** The same downloads as short links, for lists. */
export function StatementLinks({ tenantId }: { tenantId: string }) {
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
      {[["pdf", "PDF"], ["xlsx", "Excel"], ["zip", "Full backup"]].map(([format, label]) => (
        <a key={format} href={`/api/tenants/${tenantId}/statement?format=${format}`} download className="font-medium text-th-accent hover:underline">{label}</a>
      ))}
    </span>
  );
}
