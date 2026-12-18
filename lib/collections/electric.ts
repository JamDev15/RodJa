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
import { audit, inTransaction, lockKey, lockTenant, type Tx } from "./db";
import { conflict, invalid, notFound } from "./errors";
import { electricBillInputs, electricBillRoomCentavos } from "./electric-bill-math";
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

export async function addElectricReading(actor: Actor, input: ElectricReadingInput, opts: { fromBillSheet?: boolean; tx?: Tx } = {}) {
  const unit = await (opts.tx ?? prisma).unit.findUnique({ where: { id: input.unitId }, include: { property: true, roomBilling: true } });
  if (!unit) throw notFound("Room not found");
  await requireMeterAccess(actor, unit.propertyId);
  const found = await getProfile(unit.propertyId);
  // The bill sheet also works for properties on the monthly ledger (no statement billing).
  if (!opts.fromBillSheet) {
    if (!found?.enabled) throw invalid("Collections billing is turned off for this property");
    if (!found.electricSubmeterEnabled) throw invalid("Electricity sub-meter billing is turned off for this property");
  }
  const profile = { timezone: found?.timezone ?? "Asia/Manila" };
  const meterId = unit.roomBilling?.electricMeterId;
  if (!meterId) throw invalid("This room has no electric meter ID yet. Ask the administrator to add it");
  if (!isValidDate(input.readingDate)) throw invalid("Reading date must be YYYY-MM-DD");
  if (input.readingDate > todayIn(profile.timezone)) throw invalid("Reading date can't be in the future");
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(input.value?.trim() ?? "")) throw invalid("Enter the meter reading as a number (up to 3 decimals)");
  const value = new D(input.value.trim());

  const save = async (tx: Tx) => {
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
      const occupants = tenants.filter((t) => {
        const moveIn = dateIn(profile.timezone, t.moveInDate);
        const moveOut = t.moveOutDate ? dateIn(profile.timezone, t.moveOutDate) : null;
        return moveIn <= input.readingDate && (moveOut ? moveOut >= input.readingDate : t.isActive);
      });
      const tenant = opts.fromBillSheet && occupants.length !== 1 ? null : occupants[0];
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
  };
  return opts.tx ? save(opts.tx) : inTransaction(save);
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
    if (reading.charge?.ledgerMonth) throw conflict("Correct the electricity amount in the tenant’s Monthly Bill Tracker.");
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
    where: { propertyId, removedAt: null },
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

// ─── Monthly bill sheet ──────────────────────────────────────────────────────
// The owner types the main bill (amount and kWh) and every room's new reading
// on one screen. rate = amount ÷ kWh (4 decimals); each room pays its usage ×
// rate, exact to the centavo. Unticked rooms get their reading recorded but
// aren't charged that month.

function previousDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** Rooms with their last reading and current tenant, for the bill sheet. */
export async function billSheetView(actor: Actor, propertyId: string, tx?: Tx) {
  await adminProperty(actor, propertyId);
  const units = await (tx ?? prisma).unit.findMany({
    where: { propertyId, removedAt: null },
    orderBy: { unitNumber: "asc" },
    select: {
      id: true,
      unitNumber: true,
      roomBilling: { select: { electricMeterId: true } },
      tenants: { where: { isActive: true }, select: { id: true, name: true, email: true }, orderBy: { moveInDate: "desc" }, take: 1 },
      electricReadings: { where: { status: "ACTIVE" }, orderBy: [{ readingDate: "desc" }, { createdAt: "desc" }], take: 1, select: { value: true, readingDate: true } },
    },
  });
  return units.map((u) => ({
    unitId: u.id,
    unitNumber: u.unitNumber,
    meterId: u.roomBilling?.electricMeterId ?? null,
    tenantId: u.tenants[0]?.id ?? null,
    tenantName: u.tenants[0]?.name ?? null,
    hasEmail: !!u.tenants[0]?.email,
    lastValue: u.electricReadings[0]?.value.toString() ?? null,
    lastDate: u.electricReadings[0] ? fromDbDate(u.electricReadings[0].readingDate) : null,
  }));
}

export interface BillSheetInput {
  billAmount: unknown; // pesos text, e.g. "3,307.25"
  billKwh: unknown; // e.g. "227"
  billingMonth: unknown; // YYYY-MM the bill covers
  readingDate: unknown; // YYYY-MM-DD the new readings were taken
  sendEmail?: unknown;
  destination?: "LEDGER" | "STATEMENT";
  rooms: { unitId: string; oldValue?: string | null; newValue?: string | null; include?: boolean }[];
}

const READING_RE = /^\d{1,9}(\.\d{1,3})?$/;

export async function submitElectricBill(actor: Actor, propertyId: string, input: BillSheetInput) {
  const property = await adminProperty(actor, propertyId);
  const found = await getProfile(propertyId);
  const mode = input.destination ?? (found?.enabled ? "STATEMENT" : "LEDGER");
  if (mode === "STATEMENT" && !found?.enabled) throw invalid("Statement billing is turned off for this property");
  const profile = { timezone: found?.timezone ?? "Asia/Manila" };
  const billNumbers = electricBillInputs(String(input.billAmount ?? ""), String(input.billKwh ?? ""));
  if (!billNumbers) throw invalid("Enter a valid bill amount and a positive bill kWh");
  const { billCentavos: billAmountCentavos, billThousandths, rate: rateUnits } = billNumbers;
  const billKwh = new D(billThousandths).div(1000);
  const rate = new D(rateUnits).div(10000);
  const billingMonth = String(input.billingMonth ?? "");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(billingMonth)) throw invalid("Choose the month the bill is for");
  const readingDate = String(input.readingDate ?? "");
  if (!isValidDate(readingDate)) throw invalid("Enter the date the readings were taken");
  if (readingDate > todayIn(profile.timezone)) throw invalid("Reading date can't be in the future");

  const rows = (input.rooms ?? []).filter((r) => (r.newValue ?? "").trim() !== "");
  if (rows.length === 0) throw invalid("Enter at least one room's new reading");
  const unitIds = new Set(rows.map((row) => row.unitId));
  if (unitIds.size !== rows.length) throw invalid("Enter only one reading per room");

  const { bill, results } = await inTransaction(async (tx) => {
    const roomCount = await tx.unit.count({ where: { id: { in: [...unitIds] }, propertyId, removedAt: null } });
    if (roomCount !== unitIds.size) throw notFound("Room not found");
    for (const id of [...unitIds].sort()) await lockKey(tx, `emeter:${id}`);
    const sheet = new Map((await billSheetView(actor, propertyId, tx)).map((room) => [room.unitId, room]));
    for (const r of rows) {
      const room = sheet.get(r.unitId);
      if (!room) throw notFound("Room not found");
      const label = `Room ${room.unitNumber}`;
      if (room.lastDate && readingDate <= room.lastDate) throw conflict(`Room ${room.unitNumber} already has a reading on ${room.lastDate}. Use a later date`);
      const nv = r.newValue!.trim();
      if (!READING_RE.test(nv)) throw invalid(`${label}: new reading must be a number`);
      const old = room.lastValue ?? (r.oldValue ?? "").trim();
      if (!old) throw invalid(`${label}: enter the old reading (this is the room's first one)`);
      if (!READING_RE.test(old)) throw invalid(`${label}: old reading must be a number`);
      if (room.lastValue && r.oldValue && r.oldValue.trim() !== "" && !new D(r.oldValue.trim()).eq(room.lastValue)) {
        throw invalid(`${label}: the old reading should be ${room.lastValue} (last recorded). Fix it under Enter readings if it was wrong`);
      }
      if (new D(nv).lt(old)) throw invalid(`${label}: new reading (${nv}) is lower than the old one (${old})`);
      if (room.lastDate && readingDate <= room.lastDate) throw invalid(`${label} already has a reading on ${room.lastDate}. Use a later date`);
    }
    // Rooms without a sub-meter ID get one automatically.
    for (const r of rows) {
      const room = sheet.get(r.unitId)!;
      if (!room.meterId) {
        const id = `EM-${room.unitNumber}`;
        await tx.roomBilling.upsert({ where: { unitId: r.unitId }, update: { electricMeterId: id }, create: { unitId: r.unitId, electricMeterId: id } });
        room.meterId = id;
      }
    }

    const bill = await tx.electricBill.create({
      data: { accountId: property.accountId, propertyId, billingMonth, readingDate: toDbDate(readingDate), billAmountCentavos, billKwh, rate, createdBy: actor.id },
    });

    const tenants = await tx.tenant.findMany({
      where: { unitId: { in: [...unitIds] } },
      select: { id: true, name: true },
      orderBy: { id: "asc" },
    });
    for (const tenant of tenants) await lockTenant(tx, tenant.id);
    const tenantNames = new Map(tenants.map((tenant) => [tenant.id, tenant.name]));

    const results: { unitNumber: string; tenantName: string | null; tenantId?: string | null; usage: string; amountCentavos: number; charged: boolean; note?: string; chargeId?: string }[] = [];
    for (const r of rows) {
      const room = sheet.get(r.unitId)!;
      if (!room.lastValue) {
        // First reading for this room: record the old value as the starting point.
        await addElectricReading(actor, { unitId: r.unitId, readingDate: previousDay(readingDate), value: r.oldValue!.trim(), notes: "Starting reading (bill sheet)" }, { fromBillSheet: true, tx });
      }
      const { reading, chargeProposalId } = await addElectricReading(actor, { unitId: r.unitId, readingDate, value: r.newValue!.trim(), notes: `Bill ${billingMonth}` }, { fromBillSheet: true, tx });
      const usage = reading.usage ?? new D(0);
      const amount = electricBillRoomCentavos(usage.mul(1000).toNumber(), rateUnits);
      if (amount == null) throw invalid(`Room ${room.unitNumber}: the charge exceeds the supported amount`);
      if (!chargeProposalId) {
        const note = reading.isMeterReset ? "Meter baseline recorded" : "No usage";
        await tx.electricCharge.create({
          data: {
            accountId: property.accountId, propertyId, unitId: r.unitId, readingId: reading.id,
            billId: bill.id, usage, rate, amountCentavos: 0, status: "REJECTED",
            decidedBy: actor.id, decidedAt: new Date(), decisionNote: note,
          },
        });
        results.push({ unitNumber: room.unitNumber, tenantName: room.tenantName, usage: usage.toString(), amountCentavos: 0, charged: false, note });
        continue;
      }
      const proposal = await tx.electricCharge.findUniqueOrThrow({ where: { id: chargeProposalId } });
      let note: string | undefined;
      if (r.include === false) note = "Not charged this month";
      else if (!proposal.tenantId) note = "No single tenant could be assigned on the reading date";
      else if (amount <= 0) note = "Amount rounds to ₱0";
      if (!note && mode === "LEDGER" && proposal.tenantId) {
        const [paid] = await tx.$queryRaw<{ electricPaid: boolean; electricPaidAmount: number | null }[]>`
          SELECT "electricPaid", "electricPaidAmount" FROM "MonthlyLedger"
          WHERE "tenantId" = ${proposal.tenantId} AND "month" = ${billingMonth} FOR UPDATE`;
        if (paid && (paid.electricPaid || (paid.electricPaidAmount ?? 0) > 0)) {
          throw invalid(`Room ${room.unitNumber}: electricity for ${billingMonth} is already marked paid in the Monthly Bill Tracker`);
        }
      }
      await tx.electricCharge.update({
        where: { id: proposal.id },
        data: note
          ? { status: "REJECTED", rate, amountCentavos: amount, billId: bill.id, decidedBy: actor.id, decidedAt: new Date(), decisionNote: note }
          : { status: "APPROVED", rate, amountCentavos: amount, billId: bill.id, decidedBy: actor.id, decidedAt: new Date(), ledgerMonth: mode === "LEDGER" ? billingMonth : null },
      });
      if (!note && mode === "LEDGER") {
        // Fill the Electric column of that month's row in the Monthly Bill Tracker.
        // A new row holds only the electricity: rent for that month isn't
        // assumed owed (it may have been paid or tracked elsewhere).
        await tx.monthlyLedger.upsert({
          where: { tenantId_month: { tenantId: proposal.tenantId!, month: billingMonth } },
          update: { electricAmount: amount / 100, electricPaid: false },
          create: { tenantId: proposal.tenantId!, month: billingMonth, rentAmount: 0, rentPaid: true, electricAmount: amount / 100, notes: "Electricity from the electric bill. Edit this row to add rent if needed." },
        });
      }
      await audit(tx, actor, {
        entityType: "ElectricCharge",
        entityId: proposal.id,
        action: note ? "electric_charge_skipped" : "electric_charge_approved",
        propertyId,
        tenantId: proposal.tenantId,
        details: { billId: bill.id, usage: usage.toString(), rate: rate.toString(), amountCentavos: amount, note: note ?? null },
      });
      results.push({ unitNumber: room.unitNumber, tenantName: tenantNames.get(proposal.tenantId ?? "") ?? null, tenantId: proposal.tenantId, usage: usage.toString(), amountCentavos: amount, charged: !note, note, chargeId: proposal.id });
    }
    // Remember the rate (only where billing settings exist; ledger properties may have none).
    await tx.billingProfile.updateMany({ where: { propertyId }, data: { electricLastRate: rate } });

    return { bill, results };
  });

  let emailed = 0;
  if (input.sendEmail !== false) {
    for (const r of results) {
      if (r.charged && r.chargeId && (await sendElectricNotice(r.chargeId))) emailed++;
    }
  }
  const chargedTotal = results.filter((r) => r.charged).reduce((s, r) => s + r.amountCentavos, 0);
  return { billId: bill.id, mode, rate: rate.toString(), results, chargedTotalCentavos: chargedTotal, emailed };
}

/** Email one tenant their electricity breakdown. Once per charge. Never throws. */
export async function sendElectricNotice(chargeId: string): Promise<boolean> {
  try {
    const c = await prisma.electricCharge.findUnique({
      where: { id: chargeId },
      include: { bill: true, reading: { include: { unit: { include: { property: { include: { billingProfile: true } } } } } } },
    });
    if (!c || c.status !== "APPROVED" || c.emailedAt || !c.tenantId || c.amountCentavos == null) return false;
    const tenant = await prisma.tenant.findUnique({ where: { id: c.tenantId }, select: { name: true, email: true } });
    if (!tenant?.email) return false;
    const prev = c.reading.previousReadingId ? await prisma.electricReading.findUnique({ where: { id: c.reading.previousReadingId }, select: { value: true } }) : null;
    const previous = prev?.value ?? (c.reading.usage == null ? null : c.reading.value.minus(c.reading.usage));
    const { emailLayout, escapeHtml, sendEmail } = await import("@/lib/email");
    const { formatCentavos } = await import("./money");
    const { formatMonth } = await import("./calendar");
    const unitLabel = c.reading.unit.property.billingProfile?.electricUnitLabel ?? "kWh";
    const month = c.bill?.billingMonth ?? fromDbDate(c.reading.readingDate).slice(0, 7);
    const row = (k: string, v: string, strong = false) =>
      `<tr><td style="padding:6px 0;color:#6b7280">${k}</td><td style="padding:6px 0;text-align:right;${strong ? "font-weight:700;color:#111827" : ""}">${v}</td></tr>`;
    const html = emailLayout(`
      <p>Hi ${escapeHtml(tenant.name)},</p>
      <p>Here is your electricity for <strong>${escapeHtml(formatMonth(month))}</strong>, Room ${escapeHtml(c.reading.unit.unitNumber)} (${escapeHtml(c.reading.unit.property.name)}):</p>
      <table style="width:100%;border-collapse:collapse;font-size:14px;border-top:1px solid #e5e7eb;border-bottom:1px solid #e5e7eb">
        ${previous ? row("Previous reading", previous.toString()) : ""}
        ${row("New reading", c.reading.value.toString())}
        ${row("Used", `${c.usage.toString()} ${escapeHtml(unitLabel)}`)}
        ${c.bill ? row("Rate", `${formatCentavos(c.bill.billAmountCentavos)} ÷ ${c.bill.billKwh.toString()} ${escapeHtml(unitLabel)} = ₱${c.rate?.toString()} per ${escapeHtml(unitLabel)}`) : row("Rate", `₱${c.rate?.toString()} per ${escapeHtml(unitLabel)}`)}
        ${row("Your electricity", formatCentavos(c.amountCentavos), true)}
      </table>
      <p>${c.ledgerMonth ? `This is added to your ${escapeHtml(formatMonth(c.ledgerMonth))} bill.` : "This will be added to your next statement."}</p>
    `);
    const ok = await sendEmail({
      to: tenant.email,
      subject: `Your electricity for ${formatMonth(month)}: ${formatCentavos(c.amountCentavos)}`,
      html,
      log: { accountId: c.accountId, tenantId: c.tenantId, recipientType: "tenant", recipientName: tenant.name, category: "invoice" },
    });
    if (ok) await prisma.electricCharge.update({ where: { id: c.id }, data: { emailedAt: new Date() } });
    if (ok) {
      const { copyToHousehold } = await import("@/lib/household");
      await copyToHousehold(c.tenantId, { accountId: c.accountId, tenantId: c.tenantId, recipientType: "tenant", recipientName: tenant.name, category: "invoice" }, {
        email: (to, log) => sendEmail({ to, subject: `Your electricity for ${formatMonth(month)}: ${formatCentavos(c.amountCentavos ?? 0)}`, html, log }),
      });
    }
    return ok;
  } catch (err) {
    console.error("[electric] notice failed:", err);
    return false;
  }
}
