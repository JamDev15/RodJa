// The rent period a bill or payment covers, anchored on the tenant's move-in
// day. A tenant who moved in Nov 2 has periods Nov 2 – Dec 1, Dec 2 – Jan 1…
//
// `month` is the month the payment is due ("2026-12" for the Dec 2 payment).
// Paid in advance, that covers Dec 2 – Jan 1; paid after use (the owner's
// "Tenants pay after using the month" setting), it covers Nov 2 – Dec 1.

const MANILA = 8 * 3600_000;
const DAY = 86400_000;

function daysIn(y: number, m0: number) {
  return new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();
}
/** Midnight Manila on day `d` (clamped to the month's length) of month y/m0, as a Date. */
function manilaDate(y: number, m0: number, d: number) {
  const yy = y + Math.floor(m0 / 12);
  const mm = ((m0 % 12) + 12) % 12;
  return new Date(Date.UTC(yy, mm, Math.min(d, daysIn(yy, mm))) - MANILA);
}

export interface RentPeriod {
  start: Date;
  end: Date;
  label: string;
}

export function rentPeriod(moveInDate: Date, month: string, paidAfterUse: boolean): RentPeriod | null {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) return null;
  const anchorDay = new Date(moveInDate.getTime() + MANILA).getUTCDate();
  const y = Number(m[1]);
  const m0 = Number(m[2]) - 1 - (paidAfterUse ? 1 : 0);
  let start = manilaDate(y, m0, anchorDay);
  const end = new Date(manilaDate(y, m0 + 1, anchorDay).getTime() - DAY);
  if (start < moveInDate && moveInDate <= end) start = new Date(moveInDate);
  return { start, end, label: periodLabel(start, end) };
}

function fmt(d: Date, withYear: boolean) {
  return new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}), timeZone: "Asia/Manila" }).format(d);
}
function periodLabel(start: Date, end: Date) {
  const sameYear = fmt(start, true).slice(-4) === fmt(end, true).slice(-4);
  return `${fmt(start, !sameYear)} – ${fmt(end, true)}`;
}
