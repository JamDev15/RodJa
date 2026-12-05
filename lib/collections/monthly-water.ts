import { prisma } from "@/lib/prisma";
import { requireAdmin, type Actor } from "./actor";
import { addDays, cycleSchedule, dateIn, fromDbDate, isValidMonth, resolveCycleDate, toDbDate, todayIn } from "./calendar";
import { audit, inTransaction, lockKey, lockTenant } from "./db";
import { conflict, invalid, notFound } from "./errors";
import { formatCentavos } from "./money";
import { requireEnabledProfile, scheduleOf } from "./profile";
import { generateForTenant } from "./statements";
import { waterCharge, waterRate, waterUsage } from "./water-billing-math";

interface MonthlyReadingInput {
  unitId: string;
  billingMonth: string;
  previous: string;
  current: string;
  rate: string;
}

export const waterReadingSource = (id: string) => `monthly-water:${id}`;

export async function saveMonthlyWaterReading(actor: Actor, input: MonthlyReadingInput) {
  requireAdmin(actor);
  const unit = await prisma.unit.findFirst({
    where: { id: input.unitId, removedAt: null, property: { accountId: actor.accountId } },
    select: { id: true, propertyId: true },
  });
  if (!unit) throw notFound("Room not found");
  const profile = await requireEnabledProfile(unit.propertyId);
  const today = todayIn(profile.timezone);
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

  const schedule = cycleSchedule(scheduleOf(profile), `${month}-${profile.monthlyCycleKey}`);
  if (!schedule) throw invalid("Set up the monthly billing cycle in Collections settings");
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
      const charge = await tx.charge.findFirst({
        where: { accountId: actor.accountId, unitId: unit.id, sourceKey: waterReadingSource(saved.id) },
        select: { statementId: true },
      });
      return {
        readingId: saved.id,
        statementId: charge?.statementId ?? null,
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
    let dueDate = toDbDate(schedule.dueDate);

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
        start: dateIn(profile.timezone, tenant.moveInDate),
        end: tenant.moveOutDate ? dateIn(profile.timezone, tenant.moveOutDate) : null,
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
        const statement = await tx.statement.findUnique({
          where: { tenantId_periodKey: { tenantId: tenant.id, periodKey: schedule.periodKey } },
          select: { id: true, unitId: true, status: true, dueDate: true },
        });
        if (statement?.status === "PUBLISHED") {
          billingNote = "The statement has already been issued. Use the next draft’s Add a charge action for a missing water bill.";
        } else if (statement && statement.unitId !== unit.id) {
          billingNote = "The statement is for a different room. Review the tenant assignment.";
        } else if (statement) {
          statementId = statement.id;
          dueDate = statement.dueDate;
        } else {
          const result = await generateForTenant(tx, actor, profile, schedule, tenant, today);
          statementId = result.statementId;
        }
      }
    }

    // Monthly entries record the complete delta and never create an excess proposal.
    const reading = await tx.meterReading.create({
      data: {
        accountId: actor.accountId, propertyId: unit.propertyId, unitId: unit.id,
        meterId: meter.meterId, readingDate: toDbDate(readingDate), value: current,
        billingMonth: month, previousValue: previous, rateCentavos, billingNote,
        previousReadingId: baseline?.id ?? null, usage, enteredBy: actor.id, enteredByRole: actor.role,
      },
    });
    if (statementId && tenantId && rateCentavos != null) {
      const unitLabel = profile.meterUnitLabel;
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
      details: { billingMonth: month, previous, current, usage, rateCentavos, amountCentavos, statementId, billingNote },
    });
    return { readingId: reading.id, statementId, billingNote };
  });
}
