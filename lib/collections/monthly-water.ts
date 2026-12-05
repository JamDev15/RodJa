import { prisma } from "@/lib/prisma";
import { requireAdmin, type Actor } from "./actor";
import { addDays, cycleSchedule, dateIn, fromDbDate, isValidMonth, resolveCycleDate, toDbDate, todayIn } from "./calendar";
import { audit, inTransaction, lockKey, lockTenant, type Tx } from "./db";
import { conflict, invalid, notFound } from "./errors";
import { formatCentavos, legacyPesosToCentavos } from "./money";
import { getProfile, requireEnabledProfile, scheduleOf } from "./profile";
import { generateForTenant } from "./statements";
import { waterCharge, waterRate, waterUsage } from "./water-billing-math";

interface MonthlyReadingInput {
  unitId: string;
  billingMonth: string;
  previous: string;
  current: string;
  rate: string;
  destination?: "TRACKER" | "STATEMENT";
}

export const waterReadingSource = (id: string) => `monthly-water:${id}`;

async function addTrackerWaterCharge(tx: Tx, tenantId: string, month: string, amountCentavos: number) {
  // Create a water-only row when needed. Lock the row so a simultaneous
  // tracker update cannot slip between reading and adding to its balance.
  await tx.monthlyLedger.createMany({
    data: { tenantId, month, rentAmount: 0, rentPaid: true },
    skipDuplicates: true,
  });
  const [row] = await tx.$queryRaw<{
    id: string;
    waterAmount: number | null;
    waterPaidAmount: number | null;
    waterPaid: boolean;
  }[]>`SELECT "id", "waterAmount", "waterPaidAmount", "waterPaid"
      FROM "MonthlyLedger" WHERE "tenantId" = ${tenantId} AND "month" = ${month} FOR UPDATE`;
  const existing = legacyPesosToCentavos(row.waterAmount) ?? 0;
  const paid = legacyPesosToCentavos(row.waterPaidAmount) ?? (row.waterPaid ? existing : null);
  const total = existing + amountCentavos;
  return tx.monthlyLedger.update({
    where: { id: row.id },
    data: { waterAmount: total / 100, waterPaidAmount: paid == null ? null : paid / 100, waterPaid: paid != null && paid >= total },
    select: { id: true },
  });
}

export async function saveMonthlyWaterReading(actor: Actor, input: MonthlyReadingInput) {
  requireAdmin(actor);
  const unit = await prisma.unit.findFirst({
    where: { id: input.unitId, removedAt: null, property: { accountId: actor.accountId } },
    select: { id: true, propertyId: true },
  });
  if (!unit) throw notFound("Room not found");
  const destination = input.destination ?? "TRACKER";
  const statementProfile = destination === "STATEMENT" ? await requireEnabledProfile(unit.propertyId) : null;
  const profile = statementProfile ?? await getProfile(unit.propertyId);
  const timezone = profile?.timezone ?? "Asia/Manila";
  const today = todayIn(timezone);
  const month = input.billingMonth;
  if (!isValidMonth(month) || month < "1900-01" || month > today.slice(0, 7)) {
    throw invalid("Select a current or past billing month");
  }
  const usageThousandths = waterUsage(input.previous, input.current);
  if (usageThousandths == null) throw invalid("Enter both readings as numbers with up to 3 decimal places");
  if (usageThousandths < 0) throw invalid("Current reading cannot be below the previous reading");
  const rateCentavos = waterRate(input.rate);
  if (rateCentavos == null && (usageThousandths > 0 || input.rate.trim())) throw invalid("Enter a valid water rate in pesos with up to 2 decimal places");
  const amountCentavos = waterCharge(usageThousandths, rateCentavos ?? 0);
  if (amountCentavos == null) throw invalid("The water charge exceeds the supported amount");

  let schedule = statementProfile && cycleSchedule(scheduleOf(statementProfile), `${month}-${statementProfile.monthlyCycleKey}`);
  if (statementProfile && !schedule) throw invalid("Set up the monthly billing cycle in Collections settings");
  const monthEnd = resolveCycleDate(month, 31, "LAST_DAY");
  const readingDate = monthEnd < today ? monthEnd : today;
  const previous = input.previous.trim();
  const current = input.current.trim();

  return inTransaction(async (tx) => {
    await lockKey(tx, `meter:${unit.id}`);
    const saved = await tx.meterReading.findFirst({
      where: { unitId: unit.id, billingMonth: month, status: "ACTIVE" },
    });
    if (saved) {
      if (!saved.value.eq(current) || !saved.previousValue?.eq(previous) || saved.rateCentavos !== rateCentavos) {
        throw conflict("This room already has a reading for this month. Review it in Reading history.");
      }
      if (saved.trackerLedgerId) {
        const tracker = await tx.monthlyLedger.findUnique({ where: { id: saved.trackerLedgerId }, select: { tenantId: true } });
        return { readingId: saved.id, statementId: null, trackerTenantId: tracker?.tenantId ?? null,
          billingNote: tracker ? null : "The Monthly Bill Tracker row was removed." };
      }
      const charge = await tx.charge.findFirst({
        where: { accountId: actor.accountId, unitId: unit.id, sourceKey: waterReadingSource(saved.id) },
        select: { statementId: true },
      });
      return {
        readingId: saved.id,
        statementId: charge?.statementId ?? null,
        trackerTenantId: null,
        billingNote: saved.billingNote ?? (charge ? null : "The charge was removed from the draft."),
      };
    }

    const meter = await tx.roomBilling.findUnique({ where: { unitId: unit.id }, select: { meterId: true } });
    if (!meter?.meterId) throw invalid("Add a water meter ID for this room first");
    const last = await tx.meterReading.findFirst({
      where: { unitId: unit.id, status: "ACTIVE" },
      orderBy: [{ readingDate: "desc" }, { createdAt: "desc" }],
    });
    const lastDate = last ? fromDbDate(last.readingDate) : null;
    if (lastDate && lastDate >= readingDate) {
      throw conflict(`A reading already exists on ${lastDate}. Enter readings in date order to avoid billing the same usage.`);
    }
    const baseline = last?.meterId === meter.meterId ? last : null;
    if (baseline && !baseline.value.eq(previous)) {
      throw conflict("The previous reading must match the latest saved reading for this meter. Refresh and try again.");
    }

    const usage = (usageThousandths / 1000).toString();
    let billingNote: string | null = null;
    let statementId: string | null = null;
    let tenantId: string | null = null;
    let trackerLedgerId: string | null = null;
    let dueDate = schedule ? toDbDate(schedule.dueDate) : null;

    if (amountCentavos === 0) {
      billingNote = usageThousandths === 0 ? "No water used." : "The calculated charge is ₱0.00.";
    } else {
      const tenants = await tx.tenant.findMany({
        where: { unitId: unit.id },
        include: { unit: { include: { roomBilling: true, recurringCharges: true } } },
      });
      const monthStart = `${month}-01`;
      const usageStart = baseline && lastDate ? addDays(lastDate, 1) : monthStart;
      const occupancy = tenants.map((tenant) => ({
        tenant,
        start: dateIn(timezone, tenant.moveInDate),
        end: tenant.moveOutDate ? dateIn(timezone, tenant.moveOutDate) : null,
      })).filter(({ tenant, start, end }) => start <= readingDate && (end ? end >= usageStart : tenant.isActive));
      const assigned = occupancy.filter(({ end }) => !end || end >= readingDate);
      if (assigned.length === 0) {
        billingNote = "The room was vacant on the reading date.";
      } else if (assigned.length !== 1 || occupancy.length !== 1) {
        billingNote = "The room assignment is unclear for this usage period. Review the tenant assignments.";
      } else {
        const tenant = assigned[0].tenant;
        tenantId = tenant.id;
        await lockTenant(tx, tenant.id);
        if (destination === "TRACKER") {
          const ledger = await addTrackerWaterCharge(tx, tenant.id, month, amountCentavos);
          trackerLedgerId = ledger.id;
        } else if (statementProfile && schedule) {
          if (statementProfile.assignedMonthlyStart) {
            const assignment = await tx.tenant.findUniqueOrThrow({ where: { id: tenant.id }, select: { statementCycleKey: true } });
            schedule = assignment.statementCycleKey && month >= statementProfile.assignedMonthlyStart
              ? cycleSchedule(scheduleOf(statementProfile), `${month}-${assignment.statementCycleKey}`)
              : null;
            if (schedule) dueDate = toDbDate(schedule.dueDate);
          }
          if (!schedule) {
            billingNote = "Assign the tenant a monthly billing cycle and check the first billing month.";
          } else {
            const statement = await tx.statement.findUnique({
              where: { tenantId_periodKey: { tenantId: tenant.id, periodKey: schedule.periodKey } },
              select: { id: true, unitId: true, status: true, dueDate: true, scheduledMonthly: true },
            });
            if (statement?.status === "PUBLISHED") {
              billingNote = "The statement has already been issued. Use the next draft’s Add a charge action for a missing water bill.";
            } else if (statement && (statement.unitId !== unit.id || statement.scheduledMonthly !== !!statementProfile.assignedMonthlyStart)) {
              billingNote = "Review the statement’s room and billing schedule before adding charges.";
            } else if (statement) {
              statementId = statement.id;
              dueDate = statement.dueDate;
            } else {
              const result = await generateForTenant(tx, actor, statementProfile, schedule, tenant, today);
              statementId = result.statementId;
              if (!statementId) billingNote = result.notes[0] ?? "The statement could not be generated.";
            }
          }
        }
      }
    }

    // Monthly entries record the complete delta and never create an excess proposal.
    const reading = await tx.meterReading.create({
      data: {
        accountId: actor.accountId, propertyId: unit.propertyId, unitId: unit.id,
        meterId: meter.meterId, readingDate: toDbDate(readingDate), value: current,
        billingMonth: month, previousValue: previous, rateCentavos, billingNote, trackerLedgerId,
        previousReadingId: baseline?.id ?? null, usage, enteredBy: actor.id, enteredByRole: actor.role,
      },
    });
    if (statementId && tenantId && rateCentavos != null && schedule && dueDate && statementProfile) {
      const unitLabel = statementProfile.meterUnitLabel;
      await tx.statement.updateMany({ where: { id: statementId, approvedAt: { not: null } }, data: { approvedAt: null, approvedBy: null } });
      await tx.charge.create({
        data: {
          accountId: actor.accountId, propertyId: unit.propertyId, unitId: unit.id,
          tenantId, statementId, billingMonth: month, periodKey: schedule.periodKey,
          dueDate, type: "WATER",
          description: `Water bill (${reading.previousValue} to ${reading.value}, ${usage} ${unitLabel} × ${formatCentavos(rateCentavos)}/${unitLabel})`,
          amountCentavos, sourceId: reading.id, sourceKey: waterReadingSource(reading.id),
          calc: { previous: reading.previousValue!.toString(), current: reading.value.toString(), usage, rateCentavos, unit: unitLabel },
          createdBy: actor.id,
        },
      });
    }
    await audit(tx, actor, {
      entityType: "MeterReading", entityId: reading.id, action: "monthly_water_saved",
      propertyId: unit.propertyId, tenantId,
      details: { billingMonth: month, previous, current, usage, rateCentavos, amountCentavos, statementId, trackerLedgerId, billingNote },
    });
    return { readingId: reading.id, statementId, trackerTenantId: trackerLedgerId ? tenantId : null, billingNote };
  });
}
