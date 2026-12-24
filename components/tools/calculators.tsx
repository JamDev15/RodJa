"use client";
import { useId, useState, type ReactNode } from "react";
import { Plus, Printer, X } from "lucide-react";
import { BrandMark } from "@/components/public/brand";
import { moveInCost, proratedRent, submeterShare, unitRate } from "@/lib/tools";

const peso = (n: number) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(n);
const num = (s: string) => (s.trim() === "" ? NaN : Number(s));
const button = "inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-[14px] font-semibold transition-colors";

function Field({ label, hint, ...input }: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[14px] font-medium text-th-ink">{label}</label>
      <input id={id} className="th-input" autoComplete="off" {...input} {...(input.type === "number" ? { inputMode: "decimal", min: 0, step: "any" } : {})} />
      {hint && <p className="mt-1 text-[13px] text-th-muted">{hint}</p>}
    </div>
  );
}
function Frame({ form, result }: { form: ReactNode; result: ReactNode }) {
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1.2fr_1fr]">
      <div className="rounded-3xl border border-th-line bg-th-surface p-6 sm:p-8">{form}</div>
      <div aria-live="polite" className="rounded-3xl border border-th-line bg-th-tint p-6 sm:p-8">{result}</div>
    </div>
  );
}
function Total({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  return (
    <>
      <p className="text-[14px] text-th-muted">{label}</p>
      <p className="th-display tabular mt-1 break-words text-[44px] leading-tight text-th-ink">{value}</p>
      {children}
    </>
  );
}
const Row = ({ label, value }: { label: string; value: string }) => (
  <div className="flex justify-between gap-4 border-t border-th-line py-2.5 text-[15px]"><dt className="text-th-muted">{label}</dt><dd className="tabular text-right text-th-ink">{value}</dd></div>
);
const Hint = ({ children }: { children: ReactNode }) => <p className="text-[15px] leading-relaxed text-th-muted">{children}</p>;

export function ProratedCalculator() {
  const [rent, setRent] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  // Moving in: pick the first day and the last day defaults to the month's end.
  function pickFrom(v: string) {
    setFrom(v);
    const [y, m] = v.split("-").map(Number);
    if (y > 1900 && m && !to.startsWith(v.slice(0, 7))) setTo(`${v.slice(0, 7)}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`);
  }
  const r = proratedRent(num(rent), from, to);
  return (
    <Frame
      form={<div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Monthly rent (₱)" type="number" placeholder="6000" value={rent} onChange={(e) => setRent(e.target.value)} /></div>
        <Field label="First day" type="date" value={from} onChange={(e) => pickFrom(e.target.value)} />
        <Field label="Last day" type="date" value={to} onChange={(e) => setTo(e.target.value)} hint="Same month as the first day" />
      </div>}
      result={r ? <Total label="Rent for these days" value={peso(r.amount)}><dl className="mt-5"><Row label="Days stayed" value={`${r.days} of ${r.daysInMonth}`} /><Row label="Rent per day" value={peso(num(rent) / r.daysInMonth)} /></dl></Total> : <Hint>Enter the rent and two dates in the same month to see the amount.</Hint>}
    />
  );
}

export function MoveInCalculator() {
  const [f, setF] = useState({ rent: "", advance: "1", deposit: "2", other: "" });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const [rent, adv, dep, other] = [num(f.rent), num(f.advance) || 0, num(f.deposit) || 0, num(f.other) || 0];
  const r = rent > 0 ? moveInCost(rent, adv, dep, other) : null;
  const over = rent > 0 && rent <= 10000 && (adv > 1 || dep > 2);
  return (
    <Frame
      form={<div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <Field label="Monthly rent (₱)" type="number" placeholder="6000" value={f.rent} onChange={set("rent")} />
        <Field label="Other fees (₱)" type="number" placeholder="0" value={f.other} onChange={set("other")} hint="Key deposit, for example" />
        <Field label="Months of advance" type="number" value={f.advance} onChange={set("advance")} />
        <Field label="Months of deposit" type="number" value={f.deposit} onChange={set("deposit")} />
      </div>}
      result={r ? <Total label="Tenant pays at move-in" value={peso(r.total)}>
        <dl className="mt-5"><Row label="Advance rent" value={peso(r.advance)} /><Row label="Security deposit" value={peso(r.deposit)} />{r.other > 0 && <Row label="Other fees" value={peso(r.other)} />}</dl>
        {over && <p className="mt-4 rounded-xl bg-th-due-soft px-4 py-3 text-[14px] leading-relaxed text-th-due">At this rent the unit may be covered by the Rent Control Act, which allows at most 1 month advance and 2 months deposit.</p>}
      </Total> : <Hint>Enter the monthly rent to see the total.</Hint>}
    />
  );
}

export function SubmeterCalculator() {
  const [mode, setMode] = useState<"bill" | "rate">("bill");
  const [f, setF] = useState({ bill: "", usage: "", rate: "" });
  const [rooms, setRooms] = useState([{ id: 1, name: "Room 1", prev: "", curr: "" }, { id: 2, name: "Room 2", prev: "", curr: "" }]);
  const rate = mode === "bill" ? unitRate(num(f.bill), num(f.usage)) : num(f.rate) > 0 ? num(f.rate) : null;
  const rows = rooms.map((r) => ({ ...r, share: submeterShare(num(r.prev), num(r.curr), rate) }));
  const done = rows.filter((r) => r.share);
  const total = done.reduce((s, r) => s + r.share!.amount, 0);
  const setRoom = (id: number, patch: object) => setRooms(rooms.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  return (
    <Frame
      form={<>
        <fieldset>
          <legend className="mb-2 text-[14px] font-medium text-th-ink">How do you charge?</legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-[15px] text-th-ink">
            {([["bill", "Split the main bill"], ["rate", "Use my own rate"]] as const).map(([v, l]) => <label key={v} className="flex items-center gap-2"><input type="radio" name="mode" checked={mode === v} onChange={() => setMode(v)} />{l}</label>)}
          </div>
        </fieldset>
        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
          {mode === "bill" ? <>
            <Field label="Main bill total (₱)" type="number" placeholder="4800" value={f.bill} onChange={(e) => setF({ ...f, bill: e.target.value })} />
            <Field label="Main bill usage (kWh or m³)" type="number" placeholder="400" value={f.usage} onChange={(e) => setF({ ...f, usage: e.target.value })} />
          </> : <Field label="Rate per kWh or m³ (₱)" type="number" placeholder="12" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} />}
        </div>
        <div className="mt-7 space-y-5">
          {rooms.map((r) => {
            const backwards = num(r.curr) < num(r.prev);
            return (
              <div key={r.id} className="border-t border-th-line pt-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
                  <div className="col-span-2 sm:col-span-1"><Field label="Room" value={r.name} onChange={(e) => setRoom(r.id, { name: e.target.value })} /></div>
                  <Field label="Previous" type="number" value={r.prev} onChange={(e) => setRoom(r.id, { prev: e.target.value })} />
                  <Field label="Current" type="number" value={r.curr} onChange={(e) => setRoom(r.id, { curr: e.target.value })} />
                  {rooms.length > 1 && <button type="button" aria-label={`Remove ${r.name || "room"}`} onClick={() => setRooms(rooms.filter((x) => x.id !== r.id))} className="col-span-2 flex h-11 w-11 items-center justify-center self-end justify-self-end rounded-full text-th-muted hover:bg-th-raised hover:text-th-ink sm:col-span-1"><X className="h-4 w-4" /></button>}
                </div>
                {backwards && <p role="alert" className="mt-2 text-[13px] text-th-danger">The current reading should be higher than the previous one.</p>}
              </div>
            );
          })}
        </div>
        <button type="button" onClick={() => setRooms([...rooms, { id: Math.max(...rooms.map((r) => r.id)) + 1, name: `Room ${rooms.length + 1}`, prev: "", curr: "" }])} className={`${button} mt-6 border border-th-line text-th-ink hover:bg-th-raised`}><Plus className="h-4 w-4" />Add a room</button>
      </>}
      result={done.length ? <Total label="Total to collect" value={peso(total)}>
        <dl className="mt-5">{done.map((r) => <Row key={r.id} label={`${r.name || "Room"}, ${r.share!.usage} used`} value={peso(r.share!.amount)} />)}<Row label="Rate used" value={peso(rate!)} />{mode === "bill" && num(f.bill) >= total && <Row label="Not covered by submeters" value={peso(num(f.bill) - total)} />}</dl>
      </Total> : <Hint>Enter the {mode === "bill" ? "main bill" : "rate"} and at least one room&apos;s readings to see each share.</Hint>}
    />
  );
}

export function ReceiptGenerator() {
  const [f, setF] = useState({ from: "", landlord: "", unit: "", amount: "", period: "", method: "GCash", ref: "", date: "", no: "" });
  const field = (k: keyof typeof f, label: string, extra: object = {}) => <Field label={label} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...extra} />;
  const amount = num(f.amount);
  const ready = f.from.trim() !== "" && f.landlord.trim() !== "" && amount > 0;
  const date = f.date ? new Intl.DateTimeFormat("en-PH", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${f.date}T00:00:00Z`)) : "";
  const line = (l: string, v: string) => v && <div className="flex justify-between gap-6 border-t border-th-line py-2.5"><dt className="text-th-muted">{l}</dt><dd className="text-right">{v}</dd></div>;
  return (
    <Frame
      form={<>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {field("from", "Received from", { placeholder: "Tenant's name" })}
          {field("landlord", "Received by", { placeholder: "Your name or business" })}
          {field("amount", "Amount (₱)", { type: "number", placeholder: "6000" })}
          {field("period", "Payment for", { placeholder: "January 2027 rent" })}
          {field("unit", "Unit or room", { placeholder: "Room 2B" })}
          {field("date", "Date received", { type: "date" })}
          {field("method", "Paid by", { placeholder: "GCash, cash, bank" })}
          {field("ref", "Reference number", { placeholder: "Optional" })}
          {field("no", "Receipt number", { placeholder: "Optional" })}
        </div>
        <button type="button" disabled={!ready} onClick={() => window.print()} className={`${button} mt-7 bg-th-brand text-th-on-brand hover:bg-th-brand-hover disabled:cursor-not-allowed disabled:opacity-50`}><Printer className="h-4 w-4" />Print or save as PDF</button>
        {!ready && <p className="mt-2 text-[13px] text-th-muted">Add both names and the amount first.</p>}
      </>}
      result={
        <div className="th-print th-shadow rounded-2xl border border-th-line bg-th-surface p-6 text-[15px] text-th-ink">
          <div className="flex items-start justify-between gap-4"><p className="th-display text-[28px] leading-none">Rent receipt</p>{f.no && <p className="tabular text-th-muted">No. {f.no}</p>}</div>
          <p className="th-display tabular mt-5 text-[38px] leading-tight">{amount > 0 ? peso(amount) : "₱0.00"}</p>
          <dl className="mt-4">{line("Received from", f.from)}{line("Payment for", f.period)}{line("Unit", f.unit)}{line("Date received", date)}{line("Paid by", f.method)}{line("Reference", f.ref)}</dl>
          <div className="mt-12 w-56 border-t border-th-ink pt-2"><p className="font-medium">{f.landlord || "Your name"}</p><p className="text-[13px] text-th-muted">Received by</p></div>
          <p className="mt-8 flex items-center gap-2 text-[12px] text-th-muted"><BrandMark className="h-4 w-4" />Made with TenantHub, tenant-hub.app</p>
        </div>
      }
    />
  );
}
