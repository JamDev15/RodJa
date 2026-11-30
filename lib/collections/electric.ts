// Electricity billed by room sub-meter (check meter).
//
// A caretaker or admin enters each room's reading. The usage since the last
// reading becomes a PENDING ElectricCharge. The owner reviews them, types the
// rate (pesos per kWh), and approves: amount = usage × rate, rounded to the
// centavo. Approved charges go on the tenant's next draft statement once
// (sourceKey `electric:<id>`), exactly like approved water-excess proposals.

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { adminProperty, requireAdmin, requireMeterAccess, type Actor } from "./actor";
import { dateIn, fromDbDate, isValidDate, toDbDate, todayIn } from "./calendar";
import { audit, inTransaction, lockKey, lockTenant } from "./db";
import { conflict, invalid, notFound } from "./errors";
import { getProfile } from "./profile";

const D = Prisma.Decimal;

/** Parse a typed rate like "12.5" or "₱12.53" into pesos per unit. */
export function parseRate(text: unknown): Prisma.Decimal {
  const t = String(text ?? "").replace(/[₱,\s]/g, "");
  if (!/^\d{1,6}(\.\d{1,4})?$/.test(t)) throw invalid("Enter the rate per kWh as a number, e.g. 12.50");
  const rate = new D(t);
  if (rate.lte(0)) throw invalid("The rate must be more than zero");
  return rate;
}

/** usage × rate (pesos) → centavos, rounded half up. Pure (exported for tests). */
export function electricAmountCentavos(usage: Prisma.Decimal, ratePesos: Prisma.Decimal): number {
  return usage.mul(ratePesos).mul(100).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP).toNumber();
}

export interface ElectricReadingInput {
  unitId: string;
  readingDate: string;
  value: string;
  isMeterReset?: boolean;
  notes?: string | null;
}

export async function addElectricReading(actor: Actor, input: ElectricReadingInput) {
  const unit = await prisma.unit.findUnique({ where: { id: input.unitId }, include: { property: true, roomBilling: true } });
  if (!unit) throw notFound("Room not found");
  await requireMeterAccess(actor, unit.propertyId);
  const profile = await getProfile(unit.propertyId);
  if (!profile?.enabled) throw invalid("Collections billing is turned off for this property");
  if (!profile.electricSubmeterEnabled) throw invalid("Electricity sub-meter billing is turned off for this property");
  const meterId = unit.roomBilling?.electricMeterId;
  if (!meterId) throw invalid("This room has no electric meter ID yet. Ask the administrator to add it");
  if (!isValidDate(input.readingDate)) throw invalid("Reading date must be YYYY-MM-DD");
  if (input.readingDate > todayIn(profile.timezone)) throw invalid("Reading date can't be in the future");
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(input.value?.trim() ?? "")) throw invalid("Enter the meter reading as a number (up to 3 decimals)");
  const value = new D(input.value.trim());

  return inTransaction(async (tx) => {
    await lockKey(tx, `emeter:${unit.id}`);
    const prev = await tx.electricReading.findFirst({ where: { unitId: unit.id, status: "ACTIVE" }, orderBy: [{ readingDate: "desc" }, { createdAt: "desc" }] });
    if (prev) {
      const prevDate = fromDbDate(prev.readingDate);
      if (input.readingDate < prevDate) throw conflict(`A later reading (${prevDate}) already exists for this room. Readings must be entered in date order.`);
      if (input.readingDate === prevDate) throw conflict(`There's already a reading for ${prevDate}. Void it first if it was wrong.`);
    }
    const sameMeter = prev && prev.meterId === meterId;
    const isReset = !!input.isMeterReset || !sameMeter;
    if (prev && sameMeter && !input.isMeterReset && value.lt(prev.value)) {
      throw invalid(
        `This reading (${value.toString()}) is lower than the last one (${prev.value.toString()} on ${fromDbDate(prev.readingDate)}). If the meter was replaced or reset, tick "Meter replaced or reset".`,
      );
    }
    const usage = prev && !isReset ? value.minus(prev.value) : null;

    const reading = await tx.electricReading.create({
      data: {
        accountId: unit.property.accountId,
        propertyId: unit.propertyId,
        unitId: unit.id,
        meterId,
        readingDate: toDbDate(input.readingDate),
        value,
        isMeterReset: isReset,
        previousReadingId: prev?.id ?? null,
        usage,
        notes: input.notes?.trim().slice(0, 500) || null,
        enteredBy: actor.id,
        enteredByRole: actor.role,
      },
    });

    let chargeProposalId: string | null = null;
    if (usage != null && usage.gt(0)) {
      const tenants = await tx.tenant.findMany({ where: { unitId: unit.id }, orderBy: { moveInDate: "desc" } });
      const tenant = tenants.find((t) => {
        const moveIn = dateIn(profile.timezone, t.moveInDate);
        const moveOut = t.moveOutDate ? dateIn(profile.timezone, t.moveOutDate) : null;
        return moveIn <= input.readingDate && (moveOut ? moveOut >= input.readingDate : t.isActive);
      });
      const c = await tx.electricCharge.create({
        data: { accountId: unit.property.accountId, propertyId: unit.propertyId, unitId: unit.id, tenantId: tenant?.id ?? null, readingId: reading.id, usage },
      });
      chargeProposalId = c.id;
    }
    await audit(tx, actor, {
      entityType: "ElectricReading",
      entityId: reading.id,
      action: "electric_reading_entered",
      propertyId: unit.propertyId,
      details: { value: value.toString(), readingDate: input.readingDate, isMeterReset: isReset, usage: usage?.toString() ?? null },
    });
    return { reading, chargeProposalId };
  });
}

/** Admin voids a mistaken reading (only the latest, and only if nothing was billed from it). */
export async function voidElectricReading(actor: Actor, readingId: string, reason: string) {
  requireAdmin(actor);
  const why = reason?.trim();
  if (!why) throw invalid("A reason is required");
  const reading = await prisma.electricReading.findFirst({ where: { id: readingId, accountId: actor.accountId }, include: { charge: true } });
  if (!reading) throw notFound("Reading not found");
  return inTransaction(async (tx) => {
    await lockKey(tx, `emeter:${reading.unitId}`);
    const later = await tx.electricReading.findFirst({ where: { unitId: reading.unitId, status: "ACTIVE", readingDate: { gt: reading.readingDate } } });
    if (later) throw conflict("Only the most recent reading can be voided");
    if (reading.charge?.chargeId) throw conflict("The electricity charge from this reading is already on a bill. Waive that charge instead");
    await tx.electricReading.update({ where: { id: reading.id }, data: { status: "VOID", voidReason: why.slice(0, 500) } });
    if (reading.charge && reading.charge.status !== "REJECTED") {
      await tx.electricCharge.update({ where: { id: reading.charge.id }, data: { status: "REJECTED", decidedBy: actor.id, decidedAt: new Date(), decisionNote: `Reading voided: ${why}`.slice(0, 500) } });
    }
    await audit(tx, actor, { entityType: "ElectricReading", entityId: reading.id, action: "electric_reading_voided", propertyId: reading.propertyId, details: { reason: why } });
  });
}

/**
 * Approve pending electricity charges at the rate the owner typed.
 * `ids` limits it to those charges; otherwise every pending charge with a
 * tenant at this property is approved. Returns how many were approved.
 */
export async function approveElectricCharges(actor: Actor, propertyId: string, rateText: unknown, ids?: string[]) {
  await adminProperty(actor, propertyId);
  const rate = parseRate(rateText);
  const pending = await prisma.electricCharge.findMany({
    where: { propertyId, status: "PENDING", tenantId: { not: null }, ...(ids?.length ? { id: { in: ids } } : {}) },
  });
  if (pending.length === 0) throw invalid("There are no pending electricity charges to approve");
  let approved = 0;
  for (const c of pending) {
    await inTransaction(async (tx) => {
      await lockTenant(tx, c.tenantId!);
      const amount = electricAmountCentavos(c.usage, rate);
      const claimed = await tx.electricCharge.updateMany({
        where: { id: c.id, status: "PENDING" },
        data: amount > 0
          ? { status: "APPROVED", rate, amountCentavos: amount, decidedBy: actor.id, decidedAt: new Date() }
          : { status: "REJECTED", rate, amountCentavos: 0, decidedBy: actor.id, decidedAt: new Date(), decisionNote: "Amount rounds to ₱0" },
      });
      if (claimed.count === 0) return;
      if (amount > 0) approved++;
      await audit(tx, actor, {
        entityType: "ElectricCharge",
        entityId: c.id,
        action: "electric_charge_approved",
        propertyId,
        tenantId: c.tenantId,
        details: { usage: c.usage.toString(), rate: rate.toString(), amountCentavos: amount },
      });
    });
  }
  await prisma.billingProfile.update({ where: { propertyId }, data: { electricLastRate: rate } });
  return { approved, rate: rate.toString() };
}

export async function rejectElectricCharge(actor: Actor, id: string, note: string) {
  requireAdmin(actor);
  if (!note?.trim()) throw invalid("A reason is required to reject");
  const c = await prisma.electricCharge.findFirst({ where: { id, accountId: actor.accountId } });
  if (!c) throw notFound("Charge not found");
  return inTransaction(async (tx) => {
    const claimed = await tx.electricCharge.updateMany({
      where: { id, status: "PENDING" },
      data: { status: "REJECTED", decidedBy: actor.id, decidedAt: new Date(), decisionNote: note.trim().slice(0, 500) },
    });
    if (claimed.count === 0) throw conflict("This charge was already decided");
    await audit(tx, actor, { entityType: "ElectricCharge", entityId: id, action: "electric_charge_rejected", propertyId: c.propertyId, tenantId: c.tenantId, details: { note } });
  });
}

/** Rooms, electric meter ids and recent readings for entry. No money. */
export async function electricEntryView(actor: Actor, propertyId: string) {
  const property = await requireMeterAccess(actor, propertyId);
  const profile = await getProfile(propertyId);
  const units = await prisma.unit.findMany({
    where: { propertyId },
    orderBy: { unitNumber: "asc" },
    select: {
      id: true,
      unitNumber: true,
      roomBilling: { select: { electricMeterId: true } },
      electricReadings: { where: { status: "ACTIVE" }, orderBy: [{ readingDate: "desc" }, { createdAt: "desc" }], take: 3, select: { id: true, readingDate: true, value: true, usage: true, isMeterReset: true } },
    },
  });
  return {
    property: { id: property.id, name: property.name },
    enabled: !!profile?.electricSubmeterEnabled,
    unitLabel: profile?.electricUnitLabel ?? "kWh",
    readingFrequency: null as string | null,
    rooms: units.map((u) => ({
      unitId: u.id,
      unitNumber: u.unitNumber,
      meterId: u.roomBilling?.electricMeterId ?? null,
      recent: u.electricReadings.map((r) => ({ id: r.id, readingDate: fromDbDate(r.readingDate), value: r.value.toString(), usage: r.usage?.toString() ?? null, overAllowance: false, isMeterReset: r.isMeterReset })),
    })),
  };
}
