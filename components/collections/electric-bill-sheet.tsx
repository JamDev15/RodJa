"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { electricBillInputs, electricBillRoomCentavos } from "@/lib/collections/electric-bill-math";
import { formatCentavos } from "@/lib/collections/money";
import { readingThousandths } from "@/lib/collections/water-billing-math";
import type { submitElectricBill } from "@/lib/collections/electric";

type BillResult = Awaited<ReturnType<typeof submitElectricBill>>;
type Destination = BillResult["mode"];

type Room = { unitId: string; unitNumber: string; meterId: string | null; tenantId?: string | null; tenantName: string | null; hasEmail: boolean; lastValue: string | null; lastDate: string | null };

const input = "w-full rounded-lg border border-th-line bg-th-surface px-3 py-2 text-base text-th-ink focus:border-th-accent focus:outline-none";
/**
 * Monthly electricity bill sheet: bill amount ÷ kWh = rate, then each room's
 * (new − old) × rate. The figures shown here are a preview; the server
 * recalculates everything when you approve.
 */
export function ElectricBillSheet({ propertyId, rooms, unit, defaultMonth, today, statementEnabled = false }: { propertyId: string; rooms: Room[]; unit: string; defaultMonth: string; today: string; statementEnabled?: boolean }) {
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [kwh, setKwh] = useState("");
  const [month, setMonth] = useState(defaultMonth);
  const [date, setDate] = useState(today);
  const [sendEmail, setSendEmail] = useState(true);
  const [rows, setRows] = useState(() => Object.fromEntries(rooms.map((r) => [r.unitId, { old: r.lastValue ?? "", next: "", include: !!r.tenantName }])));
  const [busy, setBusy] = useState(false);

  const [mode, setMode] = useState<Destination>("LEDGER");
  const [saved, setSaved] = useState<{ month: string; bill: BillResult; emailRequested: boolean } | null>(null);
  const bill = electricBillInputs(amount, kwh);
  const calc = rooms.map((r) => {
    const row = rows[r.unitId];
    const old = readingThousandths(r.lastValue ?? row.old);
    const next = readingThousandths(row.next);
    const usage = old != null && next != null ? next - old : null;
    const amt = usage != null && usage >= 0 && bill ? electricBillRoomCentavos(usage, bill.rate) : null;
    const invalid = !!row.next.trim() && (usage == null || usage < 0 || (bill != null && amt == null));
    return { r, row, usage, amt, invalid };
  });
  const charged = calc.filter((c) => c.row.include && c.amt != null && c.amt > 0);
  const totalKwh = charged.reduce((s, c) => s + (c.usage ?? 0), 0);
  const totalAmt = charged.reduce((s, c) => s + (c.amt ?? 0), 0);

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
          destination: mode,
          rooms: rooms.map((r) => ({ unitId: r.unitId, oldValue: r.lastValue ?? rows[r.unitId].old, newValue: rows[r.unitId].next, include: rows[r.unitId].include })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not save");
      const result = data as BillResult;
      setSaved({ month, bill: result, emailRequested: sendEmail });
      toast({ title: `Electricity billed: ${formatCentavos(result.chargedTotalCentavos)}`, variant: "success" });
      setAmount("");
      setKwh("");
      setRows((previous) => Object.fromEntries(rooms.map((r) => [r.unitId, {
        ...previous[r.unitId], next: "",
      }])));
      router.refresh();
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Could not save", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  const ready = bill != null && !!month && !!date && calc.some((c) => c.row.next.trim()) && !calc.some((c) => c.invalid);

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
        {bill ? (
          <strong>
            {formatCentavos(bill.billCentavos)} ÷ {bill.billThousandths / 1000} {unit} = ₱{(bill.rate / 10000).toFixed(4)} per {unit}
          </strong>
        ) : (
          <span className="text-th-muted">enter the bill amount and {unit}</span>
        )}
      </p>

      <p className="text-sm text-th-muted">Room usage = New reading − Old reading. Amount = Room usage × Rate.</p>
      {statementEnabled && (
        <label className="block w-fit text-xs text-th-muted">
          Add electric bills to
          <select className={input} value={mode} onChange={(e) => setMode(e.target.value === "STATEMENT" ? "STATEMENT" : "LEDGER")}>
            <option value="LEDGER">Tenant’s Monthly Bill Tracker</option>
            <option value="STATEMENT">Next statement</option>
          </select>
        </label>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="text-left text-xs text-th-muted">
              <th className="py-2 pr-2">Charge</th>
              <th className="py-2 pr-2">Room</th>
              <th className="py-2 pr-2">Old reading</th>
              <th className="py-2 pr-2">New reading</th>
              <th className="py-2 pr-2 text-right">Total consumption</th>
              <th className="py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-th-line">
            {calc.map(({ r, row, usage, amt, invalid }) => (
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
                  <input className={input} inputMode="decimal" aria-label={`Room ${r.unitNumber} old reading`} value={r.lastValue ?? row.old} readOnly={!!r.lastValue} title={r.lastValue ? `Last recorded ${r.lastDate}` : "First reading: type the old value"} onChange={(e) => set(r.unitId, { old: e.target.value })} />
                </td>
                <td className="py-2 pr-2">
                  <input className={input} inputMode="decimal" placeholder={r.lastValue ? `≥ ${r.lastValue}` : ""} aria-label={`Room ${r.unitNumber} new reading`} aria-invalid={invalid} value={row.next} onChange={(e) => set(r.unitId, { next: e.target.value })} />
                </td>
                <td className={`py-2 pr-2 text-right tabular-nums ${usage != null && usage < 0 ? "text-th-danger" : ""}`}>{usage == null ? "—" : usage < 0 ? "Below old reading" : `${usage / 1000} ${unit}`}</td>
                <td className="py-2 text-right font-semibold tabular-nums">{row.include && amt != null ? formatCentavos(amt) : "—"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-th-line text-sm">
              <td colSpan={4} className="py-2 text-th-muted">
                {charged.length} room{charged.length === 1 ? "" : "s"} charged
                {bill && totalKwh > 0 && totalKwh <= bill.billThousandths ? ` · ${(bill.billThousandths - totalKwh) / 1000} ${unit} unbilled` : ""}
              </td>
              <td className="py-2 pr-2 text-right tabular-nums">{totalKwh / 1000} {unit}</td>
              <td className="py-2 text-right font-bold tabular-nums">{formatCentavos(totalAmt)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {calc.some((c) => c.invalid) && <p role="status" className="text-sm text-th-danger">Check the readings in the highlighted rooms.</p>}
      <label className="flex items-center gap-2 text-sm text-th-muted">
        <input type="checkbox" className="h-4 w-4" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} />
        Email each tenant their breakdown (old, new, {unit} used, rate, amount)
      </label>
      <Button onClick={submit} disabled={!ready || busy} className="w-full sm:w-auto">
        {busy ? "Saving…" : `Save electric bills${charged.length ? ` (${formatCentavos(totalAmt)})` : ""}`}
      </Button>
      <p className="text-xs text-th-faint">
        {mode === "LEDGER"
          ? "Each amount goes in the Electric column of the tenant's Monthly Bill Tracker for the \"Bill for\" month."
          : "Charges go on each tenant's next statement."}{" "}
        Untick a room to record its reading without charging it this month.
      </p>
      {saved && (
        <section className="space-y-2 border-t border-th-line pt-3 text-sm">
          <h2 className="font-semibold text-th-ink">Saved electric bills for {saved.month}</h2>
          <ul className="space-y-1">
            {saved.bill.results.map((room) => (
              <li key={room.unitNumber} className="text-th-muted">
                Room {room.unitNumber} · {room.usage} {unit} · {room.charged ? formatCentavos(room.amountCentavos) : room.note}
                {room.charged && saved.bill.mode === "LEDGER" && room.tenantId && (
                  <> · <Link className="text-th-accent underline" href={`/dashboard/tenants/${room.tenantId}#monthly-bill-tracker`}>{room.tenantName ?? "Tenant’s Monthly Bill Tracker"}</Link></>
                )}
              </li>
            ))}
          </ul>
          {saved.emailRequested && <p className="text-th-muted">{saved.bill.emailed} tenant emails sent.</p>}
        </section>
      )}
    </div>
  );
}
