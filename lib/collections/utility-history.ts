import { prisma } from "@/lib/prisma";
import type { Column, Sheet } from "@/lib/export/datasets";
import { adminProperty, type Actor } from "./actor";
import { fromDbDate } from "./calendar";
import { waterReadingSource } from "./monthly-water";
import { waterCharge } from "./water-billing-math";

const columns: Column[] = [
  { key: "type", label: "Record type", kind: "text" },
  { key: "billMonth", label: "Billing month", kind: "text" },
  { key: "date", label: "Reading date", kind: "date" },
  { key: "room", label: "Room", kind: "text" },
  { key: "meter", label: "Meter ID", kind: "text" },
  { key: "previous", label: "Previous reading", kind: "number" },
  { key: "current", label: "Current reading", kind: "number" },
  { key: "usage", label: "Usage", kind: "number" },
  { key: "unit", label: "Unit", kind: "text" },
  { key: "rate", label: "Rate (PHP per unit)", kind: "number" },
  { key: "calculated", label: "Calculated amount (PHP)", kind: "number" },
  { key: "billed", label: "Amount billed (PHP)", kind: "pesos" },
  { key: "destination", label: "Billing destination", kind: "text", width: 24 },
  { key: "status", label: "Reading status", kind: "text" },
  { key: "note", label: "Notes", kind: "text", width: 42 },
  { key: "id", label: "Record ID", kind: "text", width: 28 },
  { key: "tenant", label: "Tenant ID", kind: "text", width: 28 },
  { key: "billingRef", label: "Billing record ID", kind: "text", width: 28 },
];

export async function utilityHistory(actor: Actor, propertyId: string, utility: "electric" | "water") {
  const property = await adminProperty(actor, propertyId);
  return prisma.$transaction(async (tx) => {
    const profile = await tx.billingProfile.findUnique({
      where: { propertyId }, select: { electricUnitLabel: true, meterUnitLabel: true },
    });
    const scope = { propertyId, accountId: actor.accountId };

    if (utility === "electric") {
      const unit = profile?.electricUnitLabel ?? "kWh";
      const [bills, readings] = await Promise.all([
        tx.electricBill.findMany({ where: scope, orderBy: [{ billingMonth: "asc" }, { id: "asc" }] }),
        tx.electricReading.findMany({
          where: scope,
          orderBy: [{ readingDate: "asc" }, { id: "asc" }],
          include: { unit: { select: { unitNumber: true } }, charge: { include: { bill: { select: { billingMonth: true } } } } },
        }),
      ]);
      const sheet: Sheet = {
        key: "utilities", title: "Electric history",
        columns: [...columns,
          { key: "mainBill", label: "Building bill (PHP)", kind: "number" },
          { key: "mainUsage", label: "Building bill usage", kind: "number" },
          { key: "billRef", label: "Electric bill ID", kind: "text", width: 28 },
        ],
        rows: [
          ...bills.map((bill) => ({
            type: "Building bill", billMonth: bill.billingMonth, date: fromDbDate(bill.readingDate),
            unit, rate: bill.rate.toNumber(), mainBill: bill.billAmountCentavos / 100,
            mainUsage: bill.billKwh.toNumber(), id: bill.id, billRef: bill.id,
          })),
          ...readings.map((reading) => {
            const charge = reading.charge;
            return {
              type: "Room reading", billMonth: charge?.ledgerMonth ?? charge?.bill?.billingMonth,
              date: fromDbDate(reading.readingDate), room: reading.unit.unitNumber, meter: reading.meterId,
              previous: reading.usage == null ? null : reading.value.minus(reading.usage).toNumber(),
              current: reading.value.toNumber(), usage: reading.usage?.toNumber(), unit,
              rate: charge?.rate?.toNumber(), calculated: charge?.amountCentavos == null ? null : charge.amountCentavos / 100,
              billed: charge?.status === "APPROVED" && charge.amountCentavos != null ? charge.amountCentavos / 100 : null,
              destination: charge?.status === "APPROVED" ? charge.ledgerMonth ? "Monthly Bill Tracker" : charge.chargeId ? "Statement" : "Queued for statement" : charge?.status,
              status: reading.status, note: [reading.notes, reading.voidReason, charge?.decisionNote].filter(Boolean).join(" · "),
              id: reading.id, tenant: charge?.tenantId, billingRef: charge?.chargeId, billRef: charge?.billId,
            };
          }),
        ],
      };
      return { property, sheet };
    }

    const unit = profile?.meterUnitLabel ?? "m³";
    const [readings, charges] = await Promise.all([
      tx.meterReading.findMany({
        where: scope, orderBy: [{ readingDate: "asc" }, { id: "asc" }],
        include: { unit: { select: { unitNumber: true } }, excessProposal: true },
      }),
      tx.charge.findMany({
        where: { ...scope, OR: [{ sourceKey: { startsWith: "monthly-water:" } }, { type: "WATER_EXCESS" }] },
        select: { id: true, sourceKey: true, statementId: true, amountCentavos: true, tenantId: true },
      }),
    ]);
    const trackerRows = await tx.monthlyLedger.findMany({
      where: { id: { in: readings.flatMap((reading) => reading.trackerLedgerId ?? []) }, tenant: { unit: { property: { accountId: actor.accountId } } } },
      select: { id: true, tenantId: true },
    });
    const statementCharges = new Map(charges.map((charge) => [charge.sourceKey, charge]));
    const trackerTenants = new Map(trackerRows.map((row) => [row.id, row.tenantId]));
    const sheet: Sheet = {
      key: "utilities", title: "Water history",
      columns: [...columns,
        { key: "allowance", label: "Allowance", kind: "number" },
        { key: "excess", label: "Excess usage", kind: "number" },
      ],
      rows: readings.map((reading) => {
        const proposal = reading.excessProposal;
        const charge = statementCharges.get(waterReadingSource(reading.id)) ?? (proposal ? statementCharges.get(`excess:${proposal.id}`) : undefined);
        const tracker = reading.trackerLedgerId;
        const amount = reading.usage != null && reading.rateCentavos != null
          ? waterCharge(reading.usage.mul(1000).toNumber(), reading.rateCentavos)
          : proposal?.proposedCentavos ?? null;
        const rate = reading.rateCentavos ?? proposal?.rateCentavos;
        return {
          type: "Room reading", billMonth: reading.billingMonth, date: fromDbDate(reading.readingDate),
          room: reading.unit.unitNumber, meter: reading.meterId,
          previous: reading.previousValue?.toNumber() ?? (reading.usage == null ? null : reading.value.minus(reading.usage).toNumber()),
          current: reading.value.toNumber(), usage: reading.usage?.toNumber(), unit,
          rate: rate == null ? null : rate / 100, calculated: amount == null ? null : amount / 100,
          billed: charge ? charge.amountCentavos / 100 : tracker && amount != null ? amount / 100 : null,
          destination: tracker ? "Monthly Bill Tracker" : charge?.statementId ? "Statement" : proposal?.status,
          status: reading.status, note: [reading.notes, reading.voidReason, reading.billingNote, proposal?.decisionNote].filter(Boolean).join(" · "),
          id: reading.id, tenant: charge?.tenantId ?? (tracker ? trackerTenants.get(tracker) : proposal?.tenantId),
          billingRef: tracker ?? charge?.id, allowance: proposal?.allowance.toNumber(), excess: proposal?.excessUnits.toNumber(),
        };
      }),
    };
    return { property, sheet };
  }, { isolationLevel: "RepeatableRead", timeout: 30_000 });
}
