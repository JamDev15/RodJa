"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { electricBillRoomCentavos, electricRate } from "@/lib/collections/electric-bill-math";
import type { monthlyElectricView } from "@/lib/collections/monthly-electric";
import { formatCentavos } from "@/lib/collections/money";
import { readingThousandths } from "@/lib/collections/water-billing-math";

type Room = Awaited<ReturnType<typeof monthlyElectricView>>[number];
type Destination = "LEDGER" | "STATEMENT";

function RoomReading({ room, month, unit, destination, sendEmail }: { room: Room; month: string; unit: string; destination: Destination; sendEmail: boolean }) {
  const router = useRouter();
  const [enteredPrevious, setPrevious] = useState("");
  const previous = room.lastValue ?? enteredPrevious;
  const [current, setCurrent] = useState("");
  const [rate, setRate] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [refreshing, startTransition] = useTransition();
  const start = readingThousandths(previous);
  const end = readingThousandths(current);
  const usage = start == null || end == null ? null : end - start;
  const rateUnits = electricRate(rate);
  const rateIsValid = rateUnits != null || (usage === 0 && !rate.trim());
  const amount = usage != null && usage >= 0 && rateIsValid ? electricBillRoomCentavos(usage, rateUnits ?? 0) : null;
  let previewError = "";
  if (usage != null && usage < 0) previewError = "Present reading cannot be below the previous reading.";
  else if (usage == null && current && previous) previewError = "Enter readings with up to 3 decimal places.";
  else if (rate.trim() && !rateIsValid) previewError = "Enter a valid rate with up to 4 decimal places.";
  else if (usage != null && rateIsValid && amount == null) previewError = "The charge exceeds the supported amount.";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || refreshing || amount == null) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/collections/electric", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "room", unitId: room.unitId, billingMonth: month, previous, current, rate, destination, sendEmail }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error ?? "Unable to save the reading.");
        return;
      }
      toast({
        title: result.charged ? "Electric bill added" : "Reading saved",
        description: result.billingNote ?? (result.emailed ? "Breakdown emailed to the tenant." : undefined),
        variant: "success",
      });
      startTransition(() => router.refresh());
    } catch {
      setError("The save could not be confirmed. Try again with the same readings and rate.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} aria-label={`Room ${room.unitNumber}`} className="space-y-3 rounded-xl border border-th-line bg-th-surface p-4">
      <div>
        <h3 className="font-semibold text-th-ink">Room {room.unitNumber}</h3>
        <p className="text-sm text-th-muted">{room.tenantName ?? "Vacant"}{room.tenantName && !room.hasEmail ? " · no email" : ""}</p>
      </div>
      {room.savedMonths.includes(month) ? (
        <p className="text-sm text-th-muted">This month’s reading is saved. <a className="text-th-accent underline" href="#saved-electric-bills">View saved readings</a></p>
      ) : (
        <>
          <fieldset disabled={pending || refreshing} className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <label className="space-y-1 text-sm text-th-ink">
              <span>Previous reading</span>
              <Input inputMode="decimal" required readOnly={room.lastValue != null} value={previous} onChange={(e) => setPrevious(e.target.value)} />
            </label>
            <label className="space-y-1 text-sm text-th-ink">
              <span>Present reading</span>
              <Input inputMode="decimal" required value={current} onChange={(e) => setCurrent(e.target.value)} />
            </label>
            <div className="space-y-1 text-sm text-th-ink">
              <span>Total consumption</span>
              <output aria-label="Total consumption" className="flex h-10 items-center rounded-md bg-th-raised px-3 font-semibold tabular-nums">
                {usage == null || usage < 0 ? "—" : `${usage / 1000} ${unit}`}
              </output>
            </div>
            <label className="space-y-1 text-sm text-th-ink">
              <span>Rate (₱/{unit})</span>
              <Input inputMode="decimal" required={usage !== 0} value={rate} onChange={(e) => setRate(e.target.value)} />
            </label>
            <div className="space-y-1 text-sm text-th-ink">
              <span>Amount</span>
              <output aria-label="Amount" className="flex h-10 items-center rounded-md bg-th-raised px-3 font-semibold tabular-nums">
                {amount == null ? "—" : formatCentavos(amount)}
              </output>
            </div>
          </fieldset>
          {previewError && <p role="status" className="text-sm text-th-due">{previewError}</p>}
          {error && <p role="alert" className="text-sm text-th-due">{error}</p>}
          <Button type="submit" disabled={pending || refreshing || !month || amount == null}>
            {pending || refreshing ? "Saving…" : destination === "LEDGER" ? "Save & add to Electric bills" : "Save & add to next statement"}
          </Button>
        </>
      )}
    </form>
  );
}

/** Electric readings one room at a time, laid out like Water meters. */
export function MonthlyElectricEntry({ rooms, unit, today, statementEnabled }: { rooms: Room[]; unit: string; today: string; statementEnabled: boolean }) {
  const currentMonth = today.slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [chosen, setChosen] = useState<Destination>("LEDGER");
  const [sendEmail, setSendEmail] = useState(true);
  const destination = statementEnabled ? chosen : "LEDGER";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <label className="block w-fit space-y-1 text-sm text-th-ink">
          <span>Billing month</span>
          <Input type="month" min="1900-01" max={currentMonth} value={month} onChange={(e) => setMonth(e.target.value)} />
        </label>
        {statementEnabled && (
          <label className="block w-fit space-y-1 text-sm text-th-ink">
            <span>Add electric bill to</span>
            <select value={destination} onChange={(e) => setChosen(e.target.value === "STATEMENT" ? "STATEMENT" : "LEDGER")}
              className="block h-10 rounded-lg border border-th-line bg-th-surface px-3 text-sm text-th-ink">
              <option value="LEDGER">Tenant’s Monthly Bill Tracker</option>
              <option value="STATEMENT">Next statement</option>
            </select>
          </label>
        )}
      </div>
      <label className="flex items-center gap-2 text-sm text-th-muted">
        <input type="checkbox" className="h-4 w-4" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} />
        Email the tenant their breakdown when I save
      </label>
      {rooms.length === 0 && <p className="text-sm text-th-muted">No rooms are available.</p>}
      {rooms.map((room) => (
        <RoomReading key={`${room.unitId}:${month}`} room={room} month={month} unit={unit} destination={destination} sendEmail={sendEmail} />
      ))}
    </div>
  );
}
