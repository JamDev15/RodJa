// Advanced billing: official starting readings ("baselines") for each room's
// water sub-meter and the building's main meter, and rooms the caretaker
// couldn't read this month.
//
//  - A baseline needs a photo, the reading date and time, and an office
//    approval. Each room is approved on its own; one room never holds up
//    another.
//  - A room's water usage only becomes billable (excess proposals) once its
//    baseline is approved (BillingProfile.requireMeterBaseline).
//  - A correction to an approved baseline is a separate PROPOSED reading. The
//    approved one stays official until the office approves the correction.
//    If statements were already issued with water usage after the baseline,
//    they are flagged for review (audit log) — never changed automatically.
//  - A skipped room is recorded for the office instead of blocking the rest.

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireMeterAccess, type Actor } from "./actor";
import { requireAdvancedBilling } from "./advanced";
import { fromDbDate, isValidDate, isValidMonth, toDbDate, todayIn } from "./calendar";
import { audit, inTransaction, lockKey } from "./db";
import { conflict, invalid, notFound } from "./errors";
import { readUpload, storeFile } from "./files";
import { getProfile } from "./profile";
import { addMasterReading } from "@/lib/finance/utilities";

const VALUE = /^\d{1,9}(\.\d{1,3})?$/;

async function roomFor(actor: Actor, unitId: string) {
  const unit = await prisma.unit.findUnique({ where: { id: unitId }, include: { property: true, roomBilling: true } });
  if (!unit || unit.property.accountId !== actor.accountId) throw notFound("Room not found");
  await requireMeterAccess(actor, unit.propertyId);
  await requireAdvancedBilling(unit.property.accountId);
  return unit;
}

/** The approved baseline currently in force for a room's meter (or null). */
export async function approvedBaseline(unitId: string, meterId: string | null | undefined) {
  if (!meterId) return null;
  return prisma.meterReading.findFirst({ where: { unitId, meterId, isBaseline: true, baselineStatus: "APPROVED", status: "ACTIVE" }, orderBy: [{ readingDate: "desc" }, { createdAt: "desc" }] });
}

/**
 * Caretaker (or office) records a room's starting reading with a photo.
 * First baseline: becomes the start of the reading history, pending approval.
 * Correction of an approved one: kept aside (PROPOSED) until approved.
 */
export async function submitBaseline(actor: Actor, input: { unitId: string; value: string; readingDate: string; readingTime?: string | null; notes?: string | null }, photo: File | null) {
  const unit = await roomFor(actor, input.unitId);
  const profile = await getProfile(unit.propertyId);
  if (!profile?.enabled) throw invalid("Collections billing is turned off for this property");
  const meterId = unit.roomBilling?.meterId;
  if (!meterId) throw invalid("This room has no water meter ID yet — ask the office to add it");
  const value = input.value?.trim() ?? "";
  if (!VALUE.test(value)) throw invalid("Enter the meter reading as a number (up to 3 decimals)");
  if (!isValidDate(input.readingDate)) throw invalid("Reading date must be YYYY-MM-DD");
  if (input.readingDate > todayIn(profile.timezone)) throw invalid("Reading date can't be in the future");
  if (!photo || photo.size === 0) throw invalid("A photo of the meter is required for the starting reading");
  const upload = await readUpload(photo);
  if (upload.kind.mime === "application/pdf") throw invalid("Upload a photo (JPG, PNG or WEBP) of the meter");
  const stored = await storeFile({ actor, accountId: unit.property.accountId, propertyId: unit.propertyId, tenantId: null, purpose: "METER_PHOTO", file: photo }, upload);
  const time = input.readingTime && /^\d{2}:\d{2}$/.test(input.readingTime) ? input.readingTime : null;
  const notes = [time ? `Read at ${time}` : null, input.notes?.trim() || null].filter(Boolean).join(" · ").slice(0, 500) || null;

  return inTransaction(async (tx) => {
    await lockKey(tx, `meter:${unit.id}`);
    const current = await tx.meterReading.findFirst({ where: { unitId: unit.id, meterId, isBaseline: true, status: "ACTIVE", baselineStatus: { in: ["APPROVED", "PENDING"] } }, orderBy: [{ readingDate: "desc" }, { createdAt: "desc" }] });
    const isCorrection = current?.baselineStatus === "APPROVED";
    if (current?.baselineStatus === "PENDING") throw conflict("A starting reading for this room is already waiting for approval");
    const openCorrection = await tx.meterReading.findFirst({ where: { unitId: unit.id, isBaseline: true, status: "PROPOSED" } });
    if (openCorrection) throw conflict("A correction for this room is already waiting for approval");
    if (!isCorrection) {
      const later = await tx.meterReading.findFirst({ where: { unitId: unit.id, status: "ACTIVE", readingDate: { gte: toDbDate(input.readingDate) } } });
      if (later) throw conflict(`A reading on or after ${input.readingDate} already exists for this room`);
    }
    const reading = await tx.meterReading.create({
      data: {
        accountId: unit.property.accountId,
        propertyId: unit.propertyId,
        unitId: unit.id,
        meterId,
        readingDate: toDbDate(input.readingDate),
        value: new Prisma.Decimal(value),
        isMeterReset: true, // a baseline starts a new chain: no usage from it
        isBaseline: true,
        baselineStatus: "PENDING",
        photoFileId: stored.id,
        status: isCorrection ? "PROPOSED" : "ACTIVE",
        previousReadingId: isCorrection ? current!.id : null,
        notes,
        enteredBy: actor.id,
        enteredByRole: actor.role,
      },
    });
    await audit(tx, actor, { entityType: "MeterReading", entityId: reading.id, action: isCorrection ? "baseline_correction_submitted" : "baseline_submitted", propertyId: unit.propertyId, details: { value, readingDate: input.readingDate, time, replaces: isCorrection ? current!.id : null } });
    return reading;
  });
}

/** Office approves or rejects a starting reading or a correction to one. */
export async function decideBaseline(actor: Actor, readingId: string, decision: "APPROVE" | "REJECT", note?: string | null) {
  requireAdmin(actor);
  const r = await prisma.meterReading.findFirst({ where: { id: readingId, accountId: actor.accountId, isBaseline: true } });
  if (!r) throw notFound("Starting reading not found");
  if (decision === "REJECT" && !note?.trim()) throw invalid("Give a reason so the caretaker can read the meter again");
  return inTransaction(async (tx) => {
    await lockKey(tx, `meter:${r.unitId}`);
    const fresh = await tx.meterReading.findUniqueOrThrow({ where: { id: r.id } });
    if (fresh.baselineStatus !== "PENDING") throw conflict("This reading was already decided");
    const decided = { baselineDecidedBy: actor.id, baselineDecidedAt: new Date() };
    if (decision === "REJECT") {
      await tx.meterReading.update({ where: { id: r.id }, data: { ...decided, baselineStatus: "REJECTED", status: "VOID", voidReason: `Starting reading rejected: ${note!.trim()}`.slice(0, 500) } });
      await audit(tx, actor, { entityType: "MeterReading", entityId: r.id, action: "baseline_rejected", propertyId: r.propertyId, details: { reason: note } });
      return { status: "REJECTED" as const, flaggedStatements: [] as string[] };
    }
    let flagged: string[] = [];
    if (fresh.status === "PROPOSED" && fresh.previousReadingId) {
      // Correction: the old baseline stops being official; the history stays.
      const old = await tx.meterReading.findUniqueOrThrow({ where: { id: fresh.previousReadingId } });
      await tx.meterReading.update({ where: { id: old.id }, data: { baselineStatus: "SUPERSEDED" } });
      const issued = await tx.charge.findMany({
        where: { unitId: r.unitId, type: "WATER_EXCESS", status: "POSTED", createdAt: { gte: old.createdAt } },
        select: { statementId: true },
      });
      flagged = [...new Set(issued.map((c) => c.statementId).filter((x): x is string => !!x))];
      if (flagged.length) {
        await audit(tx, actor, { entityType: "MeterReading", entityId: r.id, action: "baseline_correction_review_needed", propertyId: r.propertyId, details: { statements: flagged, note: "Issued water usage may be based on the old starting reading. Review and adjust by hand if needed." } });
      }
    }
    await tx.meterReading.update({ where: { id: r.id }, data: { ...decided, baselineStatus: "APPROVED", status: "ACTIVE" } });
    await audit(tx, actor, { entityType: "MeterReading", entityId: r.id, action: "baseline_approved", propertyId: r.propertyId, details: { note: note ?? null } });
    return { status: "APPROVED" as const, flaggedStatements: flagged };
  });
}

/** Caretaker can't read a room's meter this month: flag it for the office and move on. */
export async function skipMeter(actor: Actor, input: { unitId: string; billingMonth: string; reason: string }) {
  const unit = await roomFor(actor, input.unitId);
  if (!isValidMonth(input.billingMonth)) throw invalid("Invalid month");
  const reason = input.reason?.trim();
  if (!reason) throw invalid("Say why the meter couldn't be read");
  const row = await prisma.meterSkip.upsert({
    where: { unitId_billingMonth: { unitId: unit.id, billingMonth: input.billingMonth } },
    update: { reason: reason.slice(0, 300), enteredBy: actor.id, resolvedAt: null, resolvedBy: null },
    create: { accountId: unit.property.accountId, propertyId: unit.propertyId, unitId: unit.id, billingMonth: input.billingMonth, reason: reason.slice(0, 300), enteredBy: actor.id },
  });
  await prisma.billingAuditLog.create({ data: { accountId: unit.property.accountId, propertyId: unit.propertyId, entityType: "MeterSkip", entityId: row.id, action: "meter_skipped", actorId: actor.id, actorRole: actor.role, details: { unit: unit.unitNumber, month: input.billingMonth, reason } } });
  return row;
}

export async function resolveSkip(actor: Actor, skipId: string) {
  requireAdmin(actor);
  const row = await prisma.meterSkip.findFirst({ where: { id: skipId, accountId: actor.accountId } });
  if (!row) throw notFound("Not found");
  return prisma.meterSkip.update({ where: { id: row.id }, data: { resolvedAt: new Date(), resolvedBy: actor.id } });
}

/** Per room: baseline state, pending correction, this month's reading or skip. */
export async function baselineOverview(actor: Actor, propertyId: string, month: string) {
  await requireMeterAccess(actor, propertyId);
  const units = await prisma.unit.findMany({
    where: { propertyId, removedAt: null },
    orderBy: { unitNumber: "asc" },
    select: {
      id: true,
      unitNumber: true,
      roomBilling: { select: { meterId: true } },
      meterReadings: { where: { OR: [{ isBaseline: true }, { billingMonth: month }, { status: "ACTIVE" }] }, orderBy: [{ readingDate: "desc" }, { createdAt: "desc" }], take: 12 },
    },
  });
  const skips = await prisma.meterSkip.findMany({ where: { propertyId, billingMonth: month } });
  const monthStart = toDbDate(`${month}-01`);
  return units.map((u) => {
    const baselines = u.meterReadings.filter((r) => r.isBaseline && r.meterId === u.roomBilling?.meterId);
    const approved = baselines.find((b) => b.baselineStatus === "APPROVED" && b.status === "ACTIVE") ?? null;
    const pending = baselines.find((b) => b.baselineStatus === "PENDING") ?? null;
    const latest = u.meterReadings.find((r) => r.status === "ACTIVE") ?? null;
    const thisMonth = u.meterReadings.find((r) => r.status === "ACTIVE" && !r.isBaseline && r.readingDate >= monthStart && fromDbDate(r.readingDate).startsWith(month)) ?? null;
    const skip = skips.find((s) => s.unitId === u.id) ?? null;
    return {
      unitId: u.id,
      unitNumber: u.unitNumber,
      meterId: u.roomBilling?.meterId ?? null,
      approved: approved && { id: approved.id, value: approved.value.toString(), readingDate: fromDbDate(approved.readingDate), photoFileId: approved.photoFileId },
      pending: pending && { id: pending.id, value: pending.value.toString(), readingDate: fromDbDate(pending.readingDate), photoFileId: pending.photoFileId, notes: pending.notes, isCorrection: pending.status === "PROPOSED" },
      latest: latest && { value: latest.value.toString(), readingDate: fromDbDate(latest.readingDate) },
      thisMonth: thisMonth && { value: thisMonth.value.toString(), usage: thisMonth.usage?.toString() ?? null },
      skip: skip && { id: skip.id, reason: skip.reason, resolved: !!skip.resolvedAt },
    };
  });
}

/** Building main meter starting reading (photo required). */
export async function submitMasterBaseline(actor: Actor, input: { propertyId: string; utility: string; meterLabel?: string | null; value: string; readingDate: string; notes?: string | null }, photo: File | null) {
  const property = await requireMeterAccess(actor, input.propertyId);
  await requireAdvancedBilling(property.accountId);
  if (!photo || photo.size === 0) throw invalid("A photo of the meter is required for the starting reading");
  const upload = await readUpload(photo);
  if (upload.kind.mime === "application/pdf") throw invalid("Upload a photo (JPG, PNG or WEBP) of the meter");
  const stored = await storeFile({ actor, accountId: property.accountId, propertyId: property.id, tenantId: null, purpose: "METER_PHOTO", file: photo }, upload);
  const reading = await addMasterReading(actor, { propertyId: property.id, utility: input.utility, meterLabel: input.meterLabel, value: input.value, readingDate: input.readingDate, isMeterReset: true, notes: ["Starting reading", input.notes?.trim()].filter(Boolean).join(" · ") });
  return prisma.masterMeterReading.update({ where: { id: reading.id }, data: { isBaseline: true, photoFileId: stored.id } });
}
