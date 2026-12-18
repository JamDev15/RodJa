import { redirect } from "next/navigation";
import { ElectricBillSheet } from "@/components/collections/electric-bill-sheet";
import { UtilityHistoryDownloads, UtilityHistoryPagination, utilityHistoryPage } from "@/components/collections/utility-history-downloads";
import { Section, SubNav } from "@/components/collections/bits";
import { MonthlyElectricEntry } from "@/components/collections/monthly-electric-entry";
import { RoomElectricHistory } from "@/components/collections/room-electric-history";
import { ElectricMethodPicker } from "@/components/collections/electric-method";
import type { ElectricMethod } from "@/lib/collections/electric-providers";
import Link from "next/link";
import { PropertyPicker } from "@/components/collections/property-picker";
import { formatDateOnly, formatMonth, fromDbDate, todayIn } from "@/lib/collections/calendar";
import { billSheetView } from "@/lib/collections/electric";
import { usesPerRoomElectric } from "@/lib/collections/electric-per-room";
import { monthlyElectricView } from "@/lib/collections/monthly-electric";
import { formatCentavos } from "@/lib/collections/money";
import { adminPageContext } from "@/lib/collections/page-context";
import { prisma } from "@/lib/prisma";

/** Collections › Electric bill: the month's bill ÷ kWh, then each room's old/new reading. Any property. */
export default async function ElectricBillPage({ searchParams }: { searchParams: Promise<{ propertyId?: string; historyPage?: string }> }) {
  const sp = await searchParams;
  const { actor, properties, propertyId } = await adminPageContext(sp.propertyId);
  if (!propertyId) redirect("/dashboard/properties");
  const property = await prisma.property.findFirst({ where: { id: propertyId, accountId: actor.accountId }, include: { billingProfile: true } });
  if (!property) redirect("/dashboard/collections");
  const statementEnabled = !!property.billingProfile?.enabled;
  const provider = property.billingProfile?.electricProvider || "VECO";
  const method: ElectricMethod = property.billingProfile?.vecoEnabled ? "OWN_BILL" : "COLLECT";
  const unit = property.billingProfile?.electricUnitLabel ?? "kWh";
  const today = todayIn(property.billingProfile?.timezone ?? "Asia/Manila");
  const [y, mo] = today.split("-").map(Number);
  const lastMonth = mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`;
  const historyPage = utilityHistoryPage(sp.historyPage);
  const pageSize = 12;

  if (usesPerRoomElectric(actor.accountId)) {
    const perRoom = await monthlyElectricView(actor, propertyId);
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-th-ink">Electric bill</h1>
            <p className="text-sm text-th-muted">Save metered charges to the Electric column of the tenant’s Monthly Bill Tracker.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link href="#saved-electric-bills" className="text-sm font-medium text-th-accent hover:underline">Saved readings</Link>
            <PropertyPicker properties={properties} value={propertyId} />
          </div>
        </div>
        <SubNav propertyId={propertyId} active="electric-bill" />
        <ElectricMethodPicker propertyId={propertyId} provider={provider} method={method} perRoom />
        {method === "OWN_BILL" ? (
          <Link href={`/dashboard/collections/veco?propertyId=${propertyId}`} className="inline-block text-sm font-medium text-th-accent hover:underline">
            Open {provider} receipts →
          </Link>
        ) : (
          <Section title="Monthly readings">
            <MonthlyElectricEntry key={propertyId} rooms={perRoom} unit={unit} today={today} statementEnabled={statementEnabled} />
          </Section>
        )}
        <RoomElectricHistory accountId={actor.accountId} propertyId={propertyId} unit={unit} page={historyPage} />
      </div>
    );
  }

  const [rooms, billPage] = await Promise.all([
    billSheetView(actor, propertyId),
    prisma.electricBill.findMany({
      where: { propertyId, accountId: actor.accountId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (historyPage - 1) * pageSize,
      take: pageSize + 1,
      include: { charges: { select: {
        id: true, status: true, amountCentavos: true, usage: true, decisionNote: true,
        tenantId: true, ledgerMonth: true, chargeId: true,
        reading: { select: { value: true, usage: true, unit: { select: { unitNumber: true } } } },
      } } },
    }),
  ]);

  const bills = billPage.slice(0, pageSize);
  const entries = bills.flatMap((bill) => bill.charges);
  const [tenants, postedCharges] = await Promise.all([
    prisma.tenant.findMany({
      where: { id: { in: entries.flatMap((entry) => entry.tenantId ?? []) }, unit: { property: { accountId: actor.accountId } } },
      select: { id: true, name: true },
    }),
    prisma.charge.findMany({
      where: { id: { in: entries.flatMap((entry) => entry.chargeId ?? []) }, accountId: actor.accountId, propertyId },
      select: { id: true, statementId: true },
    }),
  ]);
  const tenantNames = new Map(tenants.map((tenant) => [tenant.id, tenant.name]));
  const statementIds = new Map(postedCharges.map((charge) => [charge.id, charge.statementId]));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-th-ink">Electric bill</h1>
          <p className="text-sm text-th-muted">
            Type the main bill and each room&apos;s readings. Rate = bill ÷ {unit}; each room pays (new − old) × rate, rounded to the centavo.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link href="#saved-electric-bills" className="text-sm font-medium text-th-accent hover:underline">Saved bills</Link>
          <PropertyPicker properties={properties} value={propertyId} />
        </div>
      </div>
      <SubNav propertyId={propertyId} active="electric-bill" />

      <ElectricMethodPicker propertyId={propertyId} provider={provider} method={method} />

      {method === "OWN_BILL" ? (
        <div className="space-y-2 rounded-xl border border-th-line bg-th-surface p-5 text-sm">
          <p className="text-th-ink">
            Tenants pay {provider} themselves, so there&apos;s no bill to split here. Each month they upload a photo of their {provider} receipt in the
            tenant portal, and missing receipts get a reminder.
          </p>
          <Link href={`/dashboard/collections/veco?propertyId=${propertyId}`} className="inline-block font-medium text-th-accent hover:underline">
            Open {provider} receipts →
          </Link>
        </div>
      ) : rooms.length === 0 ? (
        <p className="rounded-xl border border-th-line bg-th-surface p-4 text-sm text-th-muted">Add units to this property first.</p>
      ) : (
        <ElectricBillSheet propertyId={propertyId} rooms={rooms} unit={unit} defaultMonth={lastMonth} today={today} statementEnabled={statementEnabled} key={propertyId} />
      )}

      <section id="saved-electric-bills" className="scroll-mt-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold text-th-ink">Saved electric bills</h2>
            <p className="text-sm text-th-muted">Downloads include all months.</p>
          </div>
          <UtilityHistoryDownloads propertyId={propertyId} utility="electric" />
        </div>
        {bills.length === 0 && <p className="text-sm text-th-muted">{historyPage === 1 ? "No electric bills saved yet." : "No bills on this page."}</p>}
        {bills.map((bill, index) => {
          const charged = bill.charges.filter((entry) => entry.status === "APPROVED");
          const total = charged.reduce((sum, entry) => sum + (entry.amountCentavos ?? 0), 0);
          return (
            <details key={bill.id} id={`electric-bill-${bill.id}`} open={index === 0} className="rounded-xl border border-th-line bg-th-surface text-sm">
              <summary className="cursor-pointer px-4 py-3 font-medium text-th-ink">
                {formatMonth(bill.billingMonth)} · {charged.length} rooms charged · {formatCentavos(total)}
              </summary>
              <p className="border-t border-th-line px-4 py-3 text-th-muted">
                Readings taken {formatDateOnly(fromDbDate(bill.readingDate))} · {formatCentavos(bill.billAmountCentavos)} ÷ {bill.billKwh.toString()} {unit} = ₱{bill.rate.toString()}/{unit}
              </p>
              {bill.charges.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[620px] text-left">
                    <thead className="bg-th-raised text-th-muted">
                      <tr>
                        <th scope="col" className="px-4 py-2">Room</th><th scope="col" className="px-3 py-2">Tenant</th>
                        <th scope="col" className="px-3 py-2 text-right">Old reading</th><th scope="col" className="px-3 py-2 text-right">New reading</th>
                        <th scope="col" className="px-3 py-2 text-right">Usage</th><th scope="col" className="px-3 py-2 text-right">Amount billed</th>
                        <th scope="col" className="px-4 py-2">Billing</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-th-line text-th-ink">
                      {[...bill.charges].sort((a, b) => a.reading.unit.unitNumber.localeCompare(b.reading.unit.unitNumber, undefined, { numeric: true })).map((entry) => {
                        const tenantName = entry.tenantId ? tenantNames.get(entry.tenantId) : null;
                        const statementId = entry.chargeId ? statementIds.get(entry.chargeId) : null;
                        return (
                          <tr key={entry.id}>
                            <th scope="row" className="px-4 py-2 font-medium">{entry.reading.unit.unitNumber}</th>
                            <td className="px-3 py-2">{tenantName ?? "—"}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{entry.reading.usage == null ? "—" : entry.reading.value.minus(entry.reading.usage).toString()}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{entry.reading.value.toString()}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{entry.reading.usage == null ? "—" : `${entry.usage} ${unit}`}</td>
                            <td className="px-3 py-2 text-right font-medium tabular-nums">{entry.status === "APPROVED" && entry.amountCentavos != null ? formatCentavos(entry.amountCentavos) : "—"}</td>
                            <td className="px-4 py-2">
                              {entry.status !== "APPROVED" ? entry.decisionNote ?? "Not billed"
                                : entry.ledgerMonth ? tenantName
                                  ? <Link className="text-th-accent underline" href={`/dashboard/tenants/${entry.tenantId}#monthly-bill-tracker`}>Monthly Bill Tracker</Link>
                                  : "Monthly Bill Tracker"
                                : statementId ? <Link className="text-th-accent underline" href={`/dashboard/collections/statements/${statementId}`}>Statement</Link>
                                  : "Queued for next statement"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : <p className="px-4 pb-3 text-th-muted">No room breakdown was recorded for this bill.</p>}
            </details>
          );
        })}
        <UtilityHistoryPagination page={historyPage} hasOlder={billPage.length > pageSize}
          href={(page) => `/dashboard/collections/electric-bill?propertyId=${encodeURIComponent(propertyId)}&historyPage=${page}#saved-electric-bills`} />
      </section>
    </div>
  );
}
