"use client";

// Caretaker water readings, one room at a time, in simple Bisaya/Cebuano
// with large numbers and buttons for a phone. Shows no money.
//   room → previous reading and date → new reading → usage → save and next.
// A lower reading is warned about; an unreadable meter can be skipped (the
// office is told) without stopping the rest of the rooms. Rooms without an
// approved starting reading ask for one, with a photo of the meter.

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export interface WalkRoom {
  unitId: string;
  unitNumber: string;
  meterId: string | null;
  approved: { value: string; readingDate: string } | null;
  pending: { value: string; readingDate: string; isCorrection: boolean } | null;
  latest: { value: string; readingDate: string } | null;
  thisMonth: { value: string; usage: string | null } | null;
  skip: { reason: string; resolved: boolean } | null;
}

const MONTHS = ["Enero", "Pebrero", "Marso", "Abril", "Mayo", "Hunyo", "Hulyo", "Agosto", "Septiyembre", "Oktubre", "Nobyembre", "Disyembre"];
function petsa(d: string) {
  const [y, m, day] = d.split("-").map(Number);
  return `${MONTHS[m - 1]} ${day}, ${y}`;
}
function thousandths(v: string): number | null {
  const m = /^(\d{1,9})(?:\.(\d{1,3}))?$/.exec(v.trim());
  return m ? Number(m[1]) * 1000 + Number((m[2] ?? "").padEnd(3, "0")) : null;
}

const big = "w-full rounded-xl border-2 border-th-line bg-th-surface px-4 py-4 text-center text-4xl font-bold tabular-nums text-th-ink focus:border-th-accent focus:outline-none";

export function CaretakerWalkthrough({ rooms, month, today, propertyId }: { rooms: WalkRoom[]; month: string; today: string; propertyId: string }) {
  const router = useRouter();
  const withMeter = rooms.filter((r) => r.meterId);
  const firstOpen = Math.max(0, withMeter.findIndex((r) => !r.thisMonth && !(r.skip && !r.skip.resolved)));
  const [index, setIndex] = useState(firstOpen);
  const [value, setValue] = useState("");
  const [reset, setReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skipping, setSkipping] = useState(false);
  const [done, setDone] = useState<Record<string, string>>({});
  const room = withMeter[index];
  const [monthName, year] = [MONTHS[Number(month.slice(5, 7)) - 1], month.slice(0, 4)];

  const usage = useMemo(() => {
    if (!room?.latest) return null;
    const a = thousandths(room.latest.value);
    const b = thousandths(value);
    return a == null || b == null ? null : (b - a) / 1000;
  }, [room, value]);

  if (withMeter.length === 0) return <p className="text-lg text-th-muted">Walay kwarto nga naay metro. Pangutan-a ang opisina.</p>;

  const finished = withMeter.every((r) => r.thisMonth || done[r.unitId] || (r.skip && !r.skip.resolved));
  function next() {
    setValue("");
    setReset(false);
    setError(null);
    setSkipping(false);
    const after = withMeter.findIndex((r, i) => i > index && !r.thisMonth && !done[r.unitId] && !(r.skip && !r.skip.resolved));
    setIndex(after >= 0 ? after : Math.min(index + 1, withMeter.length - 1));
    router.refresh();
  }

  async function post(url: string, body: BodyInit, json = true) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, { method: "POST", headers: json ? { "Content-Type": "application/json" } : undefined, body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Wala na-save. Sulayi usab.");
        return false;
      }
      return true;
    } catch {
      setError("Walay internet. Sulayi usab.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveReading() {
    if (thousandths(value) == null) return setError("Isulat ang numero sa metro (pananglitan 123.4).");
    if (usage != null && usage < 0 && !reset) return setError("Mas ubos ni sa miaging basa. Susiha usab ang metro. Kung gi-ilisan o gi-reset ang metro, i-check ang kahon sa ubos.");
    const ok = await post("/api/caretaker/readings", JSON.stringify({ unitId: room.unitId, readingDate: today, value: value.trim(), isMeterReset: reset }));
    if (ok) {
      setDone((d) => ({ ...d, [room.unitId]: value.trim() }));
      next();
    }
  }

  async function skip(reason: string) {
    const ok = await post("/api/caretaker/skips", JSON.stringify({ unitId: room.unitId, billingMonth: month, reason }));
    if (ok) {
      setDone((d) => ({ ...d, [room.unitId]: "laktaw" }));
      next();
    }
  }

  async function saveBaseline(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (thousandths(String(form.get("value") ?? "")) == null) return setError("Isulat ang numero sa metro.");
    form.set("unitId", room.unitId);
    form.set("readingDate", today);
    form.set("readingTime", new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Manila" }));
    if (await post("/api/caretaker/baselines", form, false)) {
      setDone((d) => ({ ...d, [room.unitId]: "unang basa" }));
      next();
    }
  }

  const needsBaseline = room && !room.approved && !room.pending;
  const roomDone = room && (room.thisMonth || done[room.unitId]);

  return (
    <div className="space-y-4" data-property={propertyId}>
      <p className="text-lg text-th-muted">Basa sa tubig — {monthName} {year}</p>
      <div className="flex flex-wrap gap-2">
        {withMeter.map((r, i) => {
          const state = r.thisMonth || done[r.unitId] ? "ok" : r.skip && !r.skip.resolved ? "skip" : "open";
          return (
            <button
              key={r.unitId}
              type="button"
              onClick={() => { setIndex(i); setValue(""); setError(null); setSkipping(false); }}
              className={`min-w-14 rounded-lg px-3 py-2 text-lg font-semibold ${i === index ? "ring-2 ring-th-accent" : ""} ${state === "ok" ? "bg-th-paid-soft text-th-paid" : state === "skip" ? "bg-th-due-soft text-th-due" : "bg-th-surface text-th-ink"}`}
            >
              {r.unitNumber}
            </button>
          );
        })}
      </div>

      {finished && <p className="rounded-xl bg-th-paid-soft p-4 text-xl font-semibold text-th-paid">Salamat! Nahuman na ang tanan nga kwarto karong bulana.</p>}

      {room && (
        <div className="space-y-4 rounded-2xl border border-th-line bg-th-surface p-5">
          <p className="text-3xl font-bold text-th-ink">Kwarto {room.unitNumber}</p>

          {needsBaseline ? (
            <form onSubmit={saveBaseline} className="space-y-4">
              <p className="text-lg text-th-ink">Unang basa ni nga kwarto. Kuhaan og <strong>litrato</strong> ang metro, unya isulat ang numero.</p>
              <input name="value" inputMode="decimal" placeholder="0000.0" className={big} autoComplete="off" />
              <label className="block text-lg text-th-muted">
                Litrato sa metro
                <input name="photo" type="file" accept="image/*" capture="environment" required className="mt-2 block w-full text-lg file:mr-3 file:rounded-lg file:border-0 file:bg-th-raised file:px-4 file:py-3 file:text-lg" />
              </label>
              {error && <p className="text-lg font-medium text-th-danger" role="alert">{error}</p>}
              <Button type="submit" size="lg" disabled={busy} className="h-16 w-full text-xl">{busy ? "Gi-save…" : "Ipadala sa opisina"}</Button>
            </form>
          ) : roomDone ? (
            <div className="space-y-3">
              <p className="text-2xl text-th-paid">Nahuman na: {room.thisMonth?.value ?? done[room.unitId]}{room.thisMonth?.usage ? ` (nagamit ${room.thisMonth.usage} m³)` : ""}</p>
              <Button type="button" size="lg" variant="outline" className="h-14 w-full text-lg" onClick={next}>Sunod nga kwarto →</Button>
            </div>
          ) : (
            <div className="space-y-4">
              {room.pending && <p className="text-base text-th-due">Ang unang basa naghulat pa sa aprobasyon sa opisina.</p>}
              <div className="rounded-xl bg-th-raised p-4">
                <p className="text-base text-th-muted">Miaging basa</p>
                <p className="text-4xl font-bold tabular-nums text-th-ink">{room.latest?.value ?? "—"}</p>
                {room.latest && <p className="text-base text-th-muted">{petsa(room.latest.readingDate)}</p>}
              </div>
              <label className="block text-base text-th-muted">
                Bag-ong basa
                <input value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" placeholder={room.latest?.value ?? "0000.0"} className={big} autoComplete="off" />
              </label>
              {usage != null && (
                <p className={`text-2xl font-semibold ${usage < 0 ? "text-th-danger" : "text-th-ink"}`}>
                  {usage < 0 ? "⚠ Mas ubos sa miaging basa!" : `Nagamit: ${usage.toLocaleString("en-PH", { maximumFractionDigits: 3 })} m³`}
                </p>
              )}
              {usage != null && usage < 0 && (
                <label className="flex items-center gap-3 text-lg text-th-ink">
                  <input type="checkbox" checked={reset} onChange={(e) => setReset(e.target.checked)} className="h-6 w-6" /> Gi-ilisan o gi-reset ang metro
                </label>
              )}
              {error && <p className="text-lg font-medium text-th-danger" role="alert">{error}</p>}
              <Button type="button" size="lg" disabled={busy || !value.trim()} onClick={saveReading} className="h-16 w-full text-xl">{busy ? "Gi-save…" : "I-save ug sunod →"}</Button>
              {!skipping ? (
                <Button type="button" size="lg" variant="outline" className="h-14 w-full text-lg" onClick={() => setSkipping(true)}>Dili mabasa — laktawan</Button>
              ) : (
                <div className="space-y-2">
                  <p className="text-lg text-th-ink">Ngano man?</p>
                  {["Sirado ang kwarto / walay tawo", "Dili mabasa ang metro (hugaw o guba)", "Dili maabot ang metro", "Lain pa"].map((r) => (
                    <Button key={r} type="button" variant="outline" size="lg" disabled={busy} className="h-14 w-full justify-start text-lg" onClick={() => skip(r)}>{r}</Button>
                  ))}
                  <p className="text-sm text-th-muted">Masultihan ang opisina. Padayon ka sa ubang kwarto.</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
