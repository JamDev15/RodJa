"use client";
import { useState } from "react";
import { FileSpreadsheet, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";

const PARTS = [
  ["bills", "Bills (paid / not paid)"],
  ["unpaid", "Not paid"],
  ["payments", "Payments"],
  ["tenants", "Tenants"],
  ["expenses", "Expenses"],
  ["maintenance", "Maintenance"],
] as const;

/** Monthly report: download Excel/CSV for any month, or email it now. It's also emailed automatically on the 1st. */
export function MonthlyReportCard({ defaultMonth, email }: { defaultMonth: string; email: string }) {
  const [month, setMonth] = useState(defaultMonth);
  const [sending, setSending] = useState(false);
  const q = `month=${encodeURIComponent(month)}`;

  async function send() {
    setSending(true);
    try {
      const res = await fetch("/api/reports/monthly", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ month }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Couldn't send the report");
      toast({ title: `Report sent to ${email}`, variant: "success" });
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Couldn't send the report", variant: "destructive" });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="rounded-xl border border-th-line bg-th-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-th-ink">Monthly report</h2>
          <p className="mt-1 max-w-xl text-sm text-th-muted">
            Bills paid and not paid (rent, electricity, water, other), payments, tenants, expenses by category and maintenance. Emailed to <strong>{email}</strong> automatically on the 1st of every month for the month that just ended, as Excel plus CSV.
          </p>
        </div>
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          aria-label="Report month"
          className="rounded-lg border border-th-line bg-th-surface px-3 py-2 text-base text-th-ink focus:border-th-accent focus:outline-none sm:text-sm"
        />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <a href={`/api/reports/monthly?${q}&format=xlsx`} className="inline-flex items-center gap-1.5 rounded-lg bg-th-brand px-3 py-2 text-sm font-medium text-th-on-brand hover:bg-th-brand-hover">
          <FileSpreadsheet className="h-4 w-4" /> Download Excel
        </a>
        <Button variant="outline" size="sm" onClick={send} disabled={sending || !month}>
          <Mail className="mr-1.5 h-4 w-4" /> {sending ? "Sending…" : "Email it to me now"}
        </Button>
      </div>
      <p className="mt-3 text-xs text-th-faint">
        CSV:{" "}
        {PARTS.map(([part, label], i) => (
          <span key={part}>
            {i > 0 && " · "}
            <a href={`/api/reports/monthly?${q}&format=csv&part=${part}`} className="text-th-accent hover:underline">{label}</a>
          </span>
        ))}
      </p>
    </div>
  );
}
