"use client";

import { useState } from "react";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";

type Dataset = { key: string; label: string; hint: string; periodNote: string };

export function ExportForm({ datasets, thisMonth, years }: { datasets: Dataset[]; thisMonth: string; years: string[] }) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set(datasets.map((d) => d.key)));
  const [period, setPeriod] = useState<"month" | "year" | "all">("month");
  const [month, setMonth] = useState(thisMonth);
  const [year, setYear] = useState(years[0]);
  const [busy, setBusy] = useState<"xlsx" | "csv" | null>(null);
  const all = selected.size === datasets.length;

  function toggle(key: string) {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  }

  async function download(format: "xlsx" | "csv") {
    if (selected.size === 0) return toast({ title: "Choose at least one kind of data", variant: "destructive" });
    setBusy(format);
    try {
      const q = new URLSearchParams({
        datasets: all ? "all" : [...selected].join(","),
        period,
        value: period === "month" ? month : period === "year" ? year : "",
        format,
      });
      const res = await fetch(`/api/export?${q}`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Download failed");
      const blob = await res.blob();
      const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? `tenanthub.${format}`;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Download failed", variant: "destructive" });
    } finally {
      setBusy(null);
    }
  }

  const tab = (v: typeof period, label: string) => (
    <button
      type="button"
      onClick={() => setPeriod(v)}
      className={`rounded-lg px-3 py-1.5 text-sm font-medium ${period === v ? "bg-th-brand text-th-on-brand" : "border border-th-line bg-th-surface text-th-ink hover:bg-th-raised"}`}
      aria-pressed={period === v}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-6">
      <section className="space-y-3 rounded-xl border border-th-line bg-th-surface p-4">
        <h2 className="font-semibold text-th-ink">1. Period</h2>
        <div className="flex flex-wrap gap-2">
          {tab("month", "Monthly")}
          {tab("year", "Yearly")}
          {tab("all", "All time")}
        </div>
        {period === "month" && (
          <input type="month" value={month} max={thisMonth} onChange={(e) => setMonth(e.target.value)} className="rounded-lg border border-th-line bg-th-surface px-3 py-2 text-base text-th-ink" aria-label="Month" />
        )}
        {period === "year" && (
          <select value={year} onChange={(e) => setYear(e.target.value)} className="rounded-lg border border-th-line bg-th-surface px-3 py-2 text-base text-th-ink" aria-label="Year">
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        )}
      </section>

      <section className="space-y-3 rounded-xl border border-th-line bg-th-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-th-ink">2. What to include</h2>
          <button type="button" className="text-sm text-th-accent hover:underline" onClick={() => setSelected(all ? new Set() : new Set(datasets.map((d) => d.key)))}>
            {all ? "Clear all" : "Select all"}
          </button>
        </div>
        <ul className="grid gap-2 sm:grid-cols-2">
          {datasets.map((d) => (
            <li key={d.key}>
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-th-line p-3 hover:bg-th-raised">
                <input type="checkbox" className="mt-1 h-4 w-4" checked={selected.has(d.key)} onChange={() => toggle(d.key)} />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-th-ink">{d.label}</span>
                  <span className="block text-xs text-th-muted">{d.hint}</span>
                  {period !== "all" && <span className="block text-xs text-th-faint">{d.periodNote}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3 rounded-xl border border-th-line bg-th-surface p-4">
        <h2 className="font-semibold text-th-ink">3. Download</h2>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => download("xlsx")} disabled={busy !== null}>
            <FileSpreadsheet className="mr-2 h-4 w-4" />
            {busy === "xlsx" ? "Preparing…" : "Excel (.xlsx)"}
          </Button>
          <Button variant="outline" onClick={() => download("csv")} disabled={busy !== null}>
            <FileText className="mr-2 h-4 w-4" />
            {busy === "csv" ? "Preparing…" : selected.size > 1 ? "CSV (.zip of files)" : "CSV"}
          </Button>
        </div>
        <p className="flex items-start gap-1.5 text-xs text-th-faint">
          <Download className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Excel puts each kind of data on its own tab with totals. CSV gives one file per kind of data (zipped when you pick more than one). Amounts are in pesos. Portal PINs and signatures are never included.
        </p>
      </section>
    </div>
  );
}
