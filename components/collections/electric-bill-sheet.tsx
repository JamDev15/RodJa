"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";

type Room = { unitId: string; unitNumber: string; meterId: string | null; tenantId?: string | null; tenantName: string | null; hasEmail: boolean; lastValue: string | null; lastDate: string | null };

const input = "w-full rounded-lg border border-th-line bg-th-surface px-3 py-2 text-base text-th-ink focus:border-th-accent focus:outline-none";
const peso = (n: number) => `₱${n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (s: string) => {
  const n = Number(s.replace(/[₱,\s]/g, ""));
  return s.trim() !== "" && Number.isFinite(n) ? n : null;
};

/**
 * Monthly electricity bill sheet: bill amount ÷ kWh = rate, then each room's
 * (new − old) × rate. The figures shown here are a preview; the server
 * recalculates everything when you approve.
 */
export function ElectricBillSheet({ propertyId, rooms, unit, defaultMonth, today, mode = "STATEMENT" }: { propertyId: string; rooms: Room[]; unit: string; defaultMonth: string; today: string; mode?: "STATEMENT" | "LEDGER" }) {
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [kwh, setKwh] = useState("");
  const [month, setMonth] = useState(defaultMonth);
  const [date, setDate] = useState(today);
  const [sendEmail, setSendEmail] = useState(true);
  const [rows, setRows] = useState(() => Object.fromEntries(rooms.map((r) => [r.unitId, { old: r.lastValue ?? "", next: "", include: !!r.tenantName }])));
  const [busy, setBusy] = useState(false);

  const rate = useMemo(() => {
    const a = num(amount);
    const k = num(kwh);
    return a && k ? Math.round((a / k) * 10000) / 10000 : null;
  }, [amount, kwh]);

  const calc = rooms.map((r) => {
    const row = rows[r.unitId];
    const o = num(row.old);
    const n = num(row.next);
    const usage = o != null && n != null ? Math.round((n - o) * 1000) / 1000 : null;
    const amt = usage != null && usage >= 0 && rate != null ? Math.round(usage * rate * 100) / 100 : null;
    return { r, row, usage, amt };
  });
  const charged = calc.filter((c) => c.row.include && c.amt != null && c.usage != null && c.usage >= 0);
  const totalKwh = charged.reduce((s, c) => s + (c.usage ?? 0), 0);
  const totalAmt = charged.reduce((s, c) => s + (c.amt ?? 0), 0);
  const billKwh = num(kwh);

  function set(unitId: string, patch: Partial<{ old: string; next: string; include: boolean }>) {
    setRows((s) => ({ ...s, [unitId]: { ...s[unitId], ...patch } }));
  }

  async function submit() {
    setBusy(true);
    try {
      const res = await fetch("/api/collections/electric", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bill",
          propertyId,
          billAmount: amount,
          billKwh: kwh,
          billingMonth: month,
          readingDate: date,
          sendEmail,
          rooms: rooms.map((r) => ({ unitId: r.unitId, oldValue: rows[r.unitId].old, newValue: rows[r.unitId].next, include: rows[r.unitId].include })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not save");
      toast({
        title: `Electricity billed: ${peso((data.chargedTotalCentavos ?? 0) / 100)}`,
        description: `${data.results.filter((r: { charged: boolean }) => r.charged).length} rooms at ₱${data.rate}/${unit}. ${sendEmail ? `${data.emailed} tenants emailed. ` : ""}${data.mode === "LEDGER" ? `Added to the ${month} row of each tenant's Monthly Bill Tracker.` : "Added to their next statements."}`,
        variant: "success",
      });
      setAmount("");
      setKwh("");
      router.refresh();
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Could not save", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  const ready = rate != null && charged.length > 0 && !calc.some((c) => c.usage != null && c.usage < 0);

  return (
    <div className="space-y-4 rounded-xl border border-th-line bg-th-surface p-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="text-xs text-th-muted">
          Bill amount (₱)
          <input className={input} inputMode="decimal" placeholder="3,307.25" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label className="text-xs text-th-muted">
          Bill {unit}
          <input className={input} inputMode="decimal" placeholder="227" value={kwh} onChange={(e) => setKwh(e.target.value)} />
        </label>
        <label className="text-xs text-th-muted">
          Bill for
          <input className={input} type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        </label>
        <label className="text-xs text-th-muted">
          Readings taken on
          <input className={input} type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>
      <p className="rounded-lg bg-th-raised px-3 py-2 text-sm text-th-ink">
        Rate:{" "}
        {rate != null ? (
          <strong>
            {peso(num(amount)!)} ÷ {num(kwh)} {unit} = ₱{rate.toFixed(4)} per {unit}
          </strong>
        ) : (
          <span className="text-th-muted">enter the bill amount and {unit}</span>
        )}
      </p>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="text-left text-xs text-th-muted">
              <th className="py-2 pr-2">Charge</th>
              <th className="py-2 pr-2">Room</th>
              <th className="py-2 pr-2">Old</th>
              <th className="py-2 pr-2">New</th>
              <th className="py-2 pr-2 text-right">Used</th>
              <th className="py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-th-line">
            {calc.map(({ r, row, usage, amt }) => (
              <tr key={r.unitId} className={row.include ? "" : "text-th-faint"}>
                <td className="py-2 pr-2">
                  <input type="checkbox" className="h-4 w-4" checked={row.include} disabled={!r.tenantName} onChange={(e) => set(r.unitId, { include: e.target.checked })} aria-label={`Charge room ${r.unitNumber}`} />
                </td>
                <td className="py-2 pr-2">
                  <span className="font-medium text-th-ink">Room {r.unitNumber}</span>
                  <span className="block text-xs text-th-muted">
                    {r.tenantName ?? "Vacant"}
                    {r.tenantName && !r.hasEmail ? " · no email" : ""}
                  </span>
                </td>
                <td className="py-2 pr-2">
                  <input className={input} inputMode="decimal" value={row.old} readOnly={!!r.lastValue} title={r.lastValue ? `Last recorded ${r.lastDate}` : "First reading: type the old value"} onChange={(e) => set(r.unitId, { old: e.target.value })} />
                </td>
                <td className="py-2 pr-2">
                  <input className={input} inputMode="decimal" placeholder={r.lastValue ? `≥ ${r.lastValue}` : ""} value={row.next} onChange={(e) => set(r.unitId, { next: e.target.value })} />
                </td>
                <td className={`py-2 pr-2 text-right tabular-nums ${usage != null && usage < 0 ? "text-th-danger" : ""}`}>{usage != null ? `${usage} ${unit}` : "—"}</td>
                <td className="py-2 text-right font-semibold tabular-nums">{row.include && amt != null ? peso(amt) : "—"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-th-line text-sm">
              <td colSpan={4} className="py-2 text-th-muted">
                {charged.length} room{charged.length === 1 ? "" : "s"} charged
                {billKwh != null && totalKwh > 0 ? ` · ${Math.round((billKwh - totalKwh) * 1000) / 1000} ${unit} of the bill not charged to rooms (common areas)` : ""}
              </td>
              <td className="py-2 pr-2 text-right tabular-nums">{Math.round(totalKwh * 1000) / 1000} {unit}</td>
              <td className="py-2 text-right font-bold tabular-nums">{peso(totalAmt)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <label className="flex items-center gap-2 text-sm text-th-muted">
        <input type="checkbox" className="h-4 w-4" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} />
        Email each tenant their breakdown (old, new, {unit} used, rate, amount)
      </label>
      <Button onClick={submit} disabled={!ready || busy} className="w-full sm:w-auto">
        {busy ? "Saving…" : `Approve and send${charged.length ? ` (${peso(totalAmt)})` : ""}`}
      </Button>
      <p className="text-xs text-th-faint">
        {mode === "LEDGER"
          ? "Each amount goes in the Electric column of the tenant's Monthly Bill Tracker for the \"Bill for\" month, so it also shows on your dashboard."
          : "Charges go on each tenant's next statement."}{" "}
        Untick a room to record its reading without charging it this month.
      </p>
    </div>
  );
}
