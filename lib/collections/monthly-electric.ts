// Electricity entered one room at a time, like Water meters: previous and
// present reading × a typed rate, one reading per room per billing month.
// Only for accounts in electric-per-room.ts. Uses the same reading and charge
// tables as the main-bill sheet, so the tracker, statements, emails and
// downloads treat both the same.

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { adminProperty, requireAdmin, type Actor } from "./actor";
import { addDays, dateIn, fromDbDate, isValidMonth, resolveCycleDate, toDbDate, todayIn } from "./calendar";
import { audit, inTransaction, lockKey, lockTenant } from "./db";
import { conflict, forbidden, invalid, notFound } from "./errors";
import { sendElectricNotice } from "./electric";
import { electricBillRoomCentavos, electricRate } from "./electric-bill-math";
import { usesPerRoomElectric } from "./electric-per-room";
import { getProfile, requireEnabledProfile } from "./profile";
import { readingThousandths } from "./water-billing-math";

const D = Prisma.Decimal;

// The main-bill sheet writes the same note, so a month it already billed
// counts as saved here too.
const billNote = (month: string) => `Bill ${month}`;

export interface MonthlyElectricInput {
  unitId: string;
  billingMonth: string;
  previous: string;
  current: string;
  rate: string;
  destination?: "LEDGER" | "STATEMENT";
  sendEmail?: boolean;
}

export async function monthlyElectricView(actor: Actor, propertyId: string) {
  await adminProperty(actor, propertyId);
  const units = await prisma.unit.findMany({
    where: { propertyId, removedAt: null },
    orderBy: { unitNumber: "asc" },
    select: {
      id: true,
      unitNumber: true,
      roomBilling: { select: { electricMeterId: true } },
      tenants: { where: { isActive: true }, select: { name: true, email: true }, orderBy: { moveInDate: "desc" }, take: 1 },
      electricReadings: { where: { status: "ACTIVE" }, orderBy: [{ readingDate: "desc" }, { createdAt: "desc" }], select: { meterId: true, value: true, notes: true } },
    },
  });
  return units.map((u) => {
    const latest = u.electricReadings[0];
    const sameMeter = !!latest && (!u.roomBilling?.electricMeterId || latest.meterId === u.roomBilling.electricMeterId);
    return {
      unitId: u.id,
      unitNumber: u.unitNumber,
      tenantName: u.tenants[0]?.name ?? null,
      hasEmail: !!u.tenants[0]?.email,
      lastValue: sameMeter ? latest.value.toString() : null,
      savedMonths: u.electricReadings.flatMap((r) => /^Bill (\d{4}-\d{2})$/.exec(r.notes ?? "")?.[1] ?? []),
    };
  });
}

export async function saveMonthlyElectricReading(actor: Actor, input: MonthlyElectricInput) {
  requireAdmin(actor);
  if (!usesPerRoomElectric(actor.accountId)) throw forbidden("Per-room electric bills aren't turned on for this account");
  const unit = await prisma.unit.findFirst({
    where: { id: input.unitId, removedAt: null, property: { accountId: actor.accountId } },
    select: { id: true, unitNumber: true, propertyId: true },
  });
  if (!unit) throw notFound("Room not found");
  const mode = input.destination ?? "LEDGER";
  const profile = mode === "STATEMENT" ? await requireEnabledProfile(unit.propertyId) : await getProfile(unit.propertyId);
  const timezone = profile?.timezone ?? "Asia/Manila";
  const today = todayIn(timezone);
  const month = input.billingMonth;
  if (!isValidMonth(month) || month < "1900-01" || month > today.slice(0, 7)) throw invalid("Select a current or past billing month");

  const previous = input.previous.trim();
  const current = input.current.trim();
  const start = readingThousandths(previous);
  const end = readingThousandths(current);
  if (start == null || end == null) throw invalid("Enter both readings as numbers with up to 3 decimal places");
  const used = end - start;
  if (used < 0) throw invalid("Present reading cannot be below the previous reading");
  const rateUnits = electricRate(input.rate);
  if (rateUnits == null && (used > 0 || input.rate.trim())) throw invalid("Enter a valid electric rate in pesos with up to 4 decimal places");
  const amount = electricBillRoomCentavos(used, rateUnits ?? 0);
  if (amount == null) throw invalid("The electric charge exceeds the supported amount");

  const usage = new D(used).div(1000);
  const rate = rateUnits == null ? null : new D(rateUnits).div(10000);
  const monthEnd = resolveCycleDate(month, 31, "LAST_DAY");
  const readingDate = monthEnd < today ? monthEnd : today;

  const result = await inTransaction(async (tx) => {
    await lockKey(tx, `emeter:${unit.id}`);
    const saved = await tx.electricReading.findFirst({
      where: { unitId: unit.id, status: "ACTIVE", notes: billNote(month) },
      include: { charge: true },
    });
    if (saved) {
      const same = saved.charge && saved.value.eq(current) && saved.charge.usage.eq(usage)
        && (rate ? !!saved.charge.rate?.eq(rate) : saved.charge.rate == null);
      if (!same) throw conflict("This room already has a reading for this month. Review it under Saved electric bills.");
      // A retry of a save that already went through: never bill twice.
      return { readingId: saved.id, chargeId: saved.charge!.id, charged: saved.charge!.status === "APPROVED", billingNote: saved.charge!.decisionNote };
    }

    const last = await tx.electricReading.findFirst({ where: { unitId: unit.id, status: "ACTIVE" }, orderBy: [{ readingDate: "desc" }, { createdAt: "desc" }] });
    const lastDate = last ? fromDbDate(last.readingDate) : null;
    if (lastDate && lastDate >= readingDate) {
      throw conflict(`A reading already exists on ${lastDate}. Enter readings in date order to avoid billing the same usage.`);
    }
    // Rooms without an electric meter ID get one automatically.
    const room = await tx.roomBilling.findUnique({ where: { unitId: unit.id }, select: { electricMeterId: true } });
    const meterId = room?.electricMeterId || last?.meterId || `EM-${unit.unitNumber}`;
    if (!room?.electricMeterId) {
      await tx.roomBilling.upsert({ where: { unitId: unit.id }, update: { electricMeterId: meterId }, create: { unitId: unit.id, electricMeterId: meterId } });
    }
    const baseline = last?.meterId === meterId ? last : null;
    if (baseline && !baseline.value.eq(previous)) {
      throw conflict("The previous reading must match the latest saved reading for this room. Refresh and try again.");
    }

    let billingNote: string | null = null;
    let tenantId: string | null = null;
    if (amount === 0) {
      billingNote = used === 0 ? "No electricity used." : "The calculated charge is ₱0.00.";
    } else {
      const usageStart = baseline && lastDate ? addDays(lastDate, 1) : `${month}-01`;
      const tenants = await tx.tenant.findMany({ where: { unitId: unit.id, deletedAt: null }, select: { id: true, isActive: true, moveInDate: true, moveOutDate: true } });
      const occupancy = tenants.map((t) => ({
        id: t.id, isActive: t.isActive,
        start: dateIn(timezone, t.moveInDate),
        end: t.moveOutDate ? dateIn(timezone, t.moveOutDate) : null,
      })).filter((t) => t.start <= readingDate && (t.end ? t.end >= usageStart : t.isActive));
      const assigned = occupancy.filter((t) => !t.end || t.end >= readingDate);
      if (assigned.length === 0) billingNote = "The room was vacant on the reading date.";
      else if (occupancy.length !== 1) billingNote = "The room assignment is unclear for this usage period. Review the tenant assignments.";
      else tenantId = assigned[0].id;
    }

    if (tenantId && mode === "LEDGER") {
      await lockTenant(tx, tenantId);
      const [row] = await tx.$queryRaw<{ electricPaid: boolean; electricPaidAmount: number | null }[]>`
        SELECT "electricPaid", "electricPaidAmount" FROM "MonthlyLedger"
        WHERE "tenantId" = ${tenantId} AND "month" = ${month} FOR UPDATE`;
      if (row && (row.electricPaid || (row.electricPaidAmount ?? 0) > 0)) {
        throw invalid(`Electricity for ${month} is already marked paid in the Monthly Bill Tracker`);
      }
      // Same as the main-bill sheet: fill the Electric column; a new row holds
      // only the electricity, so rent isn't assumed owed.
      await tx.monthlyLedger.upsert({
        where: { tenantId_month: { tenantId, month } },
        update: { electricAmount: amount / 100, electricPaid: false },
        create: { tenantId, month, rentAmount: 0, rentPaid: true, electricAmount: amount / 100, notes: "Electricity from the electric bill. Edit this row to add rent if needed." },
      });
    }

    const reading = await tx.electricReading.create({
      data: {
        accountId: actor.accountId, propertyId: unit.propertyId, unitId: unit.id, meterId,
        readingDate: toDbDate(readingDate), value: current, usage, previousReadingId: baseline?.id ?? null,
        notes: billNote(month), enteredBy: actor.id, enteredByRole: actor.role,
      },
    });
    const charge = await tx.electricCharge.create({
      data: {
        accountId: actor.accountId, propertyId: unit.propertyId, unitId: unit.id, tenantId, readingId: reading.id,
        usage, rate, amountCentavos: amount, status: billingNote ? "REJECTED" : "APPROVED", decisionNote: billingNote,
        decidedBy: actor.id, decidedAt: new Date(), ledgerMonth: !billingNote && mode === "LEDGER" ? month : null,
      },
    });
    if (rate) await tx.billingProfile.updateMany({ where: { propertyId: unit.propertyId }, data: { electricLastRate: rate } });
    await audit(tx, actor, {
      entityType: "ElectricReading", entityId: reading.id, action: "monthly_electric_saved",
      propertyId: unit.propertyId, tenantId,
      details: { billingMonth: month, previous, current, usage: usage.toString(), rate: rate?.toString() ?? null, amountCentavos: amount, destination: mode, billingNote },
    });
    return { readingId: reading.id, chargeId: charge.id, charged: !billingNote, billingNote };
  });

  const emailed = result.charged && input.sendEmail === true ? await sendElectricNotice(result.chargeId) : false;
  return { ...result, emailed };
}
