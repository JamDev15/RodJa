"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import type { meterEntryView } from "@/lib/collections/meters";
import { formatCentavos } from "@/lib/collections/money";
import { waterCharge, waterRate, waterUsage } from "@/lib/collections/water-billing-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { ActionForm } from "./action-form";

type MeterView = Awaited<ReturnType<typeof meterEntryView>>;
type Room = MeterView["rooms"][number];
type Destination = "TRACKER" | "STATEMENT";

function RoomReading({ room, month, unitLabel, destination }: { room: Room; month: string; unitLabel: string; destination: Destination }) {
  const router = useRouter();
  const latest = room.recent[0];
  const baseline = latest?.meterId === room.meterId ? latest : undefined;
  const [enteredPrevious, setPrevious] = useState("");
  const previous = baseline?.value ?? enteredPrevious;
  const [current, setCurrent] = useState("");
  const [rate, setRate] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [refreshing, startTransition] = useTransition();
  const usage = waterUsage(previous, current);
  const rateCentavos = waterRate(rate);
  const rateIsValid = rateCentavos != null || (usage === 0 && !rate.trim());
  const amount = usage != null && usage >= 0 && rateIsValid ? waterCharge(usage, rateCentavos ?? 0) : null;
  let previewError = "";
  if (usage != null && usage < 0) previewError = "Current reading cannot be below the previous reading.";
  else if (usage == null && current && previous) previewError = "Enter readings with up to 3 decimal places.";
  else if (rate.trim() && !rateIsValid) previewError = "Enter a valid rate with up to 2 decimal places.";
  else if (usage != null && rateIsValid && amount == null) previewError = "The charge exceeds the supported amount.";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || refreshing || amount == null) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/collections/readings/monthly", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ unitId: room.unitId, billingMonth: month, previous, current, rate, destination }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error ?? "Unable to save the reading.");
        return;
      }
      toast({
        title: result.statementId || result.trackerTenantId ? "Water bill added" : "Reading saved",
        description: result.billingNote ?? undefined,
        variant: "success",
      });
      startTransition(() => router.refresh());
    } catch {
      setError("The save could not be confirmed. Try again with the same readings and rate.");
    } finally {
      setPending(false);
    }
  }

  if (!room.meterId) {
    return (
      <div className="rounded-xl border border-th-line bg-th-surface p-4">
        <h3 className="font-semibold text-th-ink">Room {room.unitNumber}</h3>
        <p className="mb-2 text-sm text-th-muted">Add a water meter ID to enter readings.</p>
        <ActionForm url={`/api/collections/rooms/${room.unitId}`} body={{ action: "settings" }}
          fields={[{ name: "meterId", label: "Water meter ID", type: "text", required: true }]}
          submitLabel="Add meter ID" successMessage="Meter ID saved" />
      </div>
    );
  }

  const savedReading = room.recent.find((reading) => reading.billingMonth === month);
  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-th-line bg-th-surface p-4">
      <div>
        <h3 className="font-semibold text-th-ink">Room {room.unitNumber}</h3>
        <p className="text-sm text-th-muted">Meter {room.meterId}</p>
      </div>
      {savedReading ? (
        <p className="text-sm text-th-muted">This month’s reading is saved. <a className="text-th-accent underline" href="#water-reading-history">View saved readings</a></p>
      ) : (
        <>
          <fieldset disabled={pending || refreshing} className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <label className="space-y-1 text-sm text-th-ink">
              <span>Previous reading</span>
              <Input inputMode="decimal" required readOnly={!!baseline} value={previous} onChange={(e) => setPrevious(e.target.value)} />
            </label>
            <label className="space-y-1 text-sm text-th-ink">
              <span>Present reading</span>
              <Input inputMode="decimal" required value={current} onChange={(e) => setCurrent(e.target.value)} />
            </label>
            <div className="space-y-1 text-sm text-th-ink">
              <span>Total consumption</span>
              <output aria-label="Total consumption" className="flex h-10 items-center rounded-md bg-th-raised px-3 font-semibold tabular-nums">
                {usage == null || usage < 0 ? "—" : `${usage / 1000} ${unitLabel}`}
              </output>
            </div>
            <label className="space-y-1 text-sm text-th-ink">
              <span>Rate (₱/{unitLabel})</span>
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
            {pending || refreshing ? "Saving…" : destination === "TRACKER" ? "Save & add to Water bills" : "Save & add to statement"}
          </Button>
        </>
      )}
    </form>
  );
}

export function MonthlyWaterEntry({ view, today, statementEnabled }: { view: MeterView; today: string; statementEnabled: boolean }) {
  const currentMonth = today.slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [destination, setDestination] = useState<Destination>("TRACKER");
  const billingDestination = statementEnabled ? destination : "TRACKER";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <label className="block w-fit space-y-1 text-sm text-th-ink">
          <span>Billing month</span>
          <Input type="month" min="1900-01" max={currentMonth} value={month} onChange={(e) => setMonth(e.target.value)} />
        </label>
        {statementEnabled && (
          <label className="block w-fit space-y-1 text-sm text-th-ink">
            <span>Add water bill to</span>
            <select value={billingDestination} onChange={(e) => setDestination(e.target.value === "STATEMENT" ? "STATEMENT" : "TRACKER")}
              className="block h-10 rounded-lg border border-th-line bg-th-surface px-3 text-sm text-th-ink">
              <option value="TRACKER">Tenant’s Monthly Bill Tracker</option>
              <option value="STATEMENT">Draft statement</option>
            </select>
          </label>
        )}
      </div>
      {view.rooms.length === 0 && <p className="text-sm text-th-muted">No rooms are available.</p>}
      {view.rooms.map((room) => (
        <RoomReading key={`${room.unitId}:${room.meterId}:${month}`} room={room} month={month} unitLabel={view.unitLabel} destination={billingDestination} />
      ))}
    </div>
  );
}
