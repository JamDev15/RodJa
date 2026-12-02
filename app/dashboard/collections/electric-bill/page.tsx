import { redirect } from "next/navigation";
import { ElectricBillSheet } from "@/components/collections/electric-bill-sheet";
import { SubNav } from "@/components/collections/bits";
import { ElectricMethodPicker } from "@/components/collections/electric-method";
import type { ElectricMethod } from "@/lib/collections/electric-providers";
import Link from "next/link";
import { PropertyPicker } from "@/components/collections/property-picker";
import { todayIn } from "@/lib/collections/calendar";
import { billSheetView } from "@/lib/collections/electric";
import { formatCentavos } from "@/lib/collections/money";
import { adminPageContext } from "@/lib/collections/page-context";
import { prisma } from "@/lib/prisma";

/** Collections › Electric bill: the month's bill ÷ kWh, then each room's old/new reading. Any property. */
export default async function ElectricBillPage({ searchParams }: { searchParams: Promise<{ propertyId?: string }> }) {
  const sp = await searchParams;
  const { actor, properties, propertyId } = await adminPageContext(sp.propertyId);
  if (!propertyId) redirect("/dashboard/properties");
  const property = await prisma.property.findFirst({ where: { id: propertyId, accountId: actor.accountId }, include: { billingProfile: true } });
  if (!property) redirect("/dashboard/collections");
  const statementMode = !!property.billingProfile?.enabled;
  const provider = property.billingProfile?.electricProvider || "VECO";
  const method: ElectricMethod = property.billingProfile?.vecoEnabled ? "OWN_BILL" : "COLLECT";
  const unit = property.billingProfile?.electricUnitLabel ?? "kWh";
  const today = todayIn(property.billingProfile?.timezone ?? "Asia/Manila");
  const [y, mo] = today.split("-").map(Number);
  const lastMonth = mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`;
  const [rooms, bills] = await Promise.all([
    billSheetView(actor, propertyId),
    prisma.electricBill.findMany({ where: { propertyId }, orderBy: { createdAt: "desc" }, take: 12, include: { charges: { select: { status: true, amountCentavos: true, emailedAt: true } } } }),
  ]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-th-ink">Electric bill</h1>
          <p className="text-sm text-th-muted">
            Type the main bill and each room&apos;s readings. Rate = bill ÷ {unit}; each room pays (new − old) × rate, exact to the centavo.{" "}
            {statementMode ? "Amounts go on each tenant's next statement." : "Amounts go in the Electric column of each tenant's Monthly Bill Tracker."}
          </p>
        </div>
        <PropertyPicker properties={properties} value={propertyId} />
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
        <ElectricBillSheet propertyId={propertyId} rooms={rooms} unit={unit} defaultMonth={lastMonth} today={today} mode={statementMode ? "STATEMENT" : "LEDGER"} />
      )}

      {bills.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold text-th-ink">Past bills</h2>
          <ul className="space-y-1 text-sm">
            {bills.map((b) => {
              const charged = b.charges.filter((c) => c.status === "APPROVED");
              return (
                <li key={b.id} className="flex flex-wrap justify-between gap-2 rounded-lg border border-th-line bg-th-surface px-3 py-2">
                  <span className="text-th-ink">
                    {b.billingMonth}: {formatCentavos(b.billAmountCentavos)} ÷ {b.billKwh.toString()} {unit} = ₱{b.rate.toString()}/{unit}
                  </span>
                  <span className="text-th-muted">
                    {charged.length} rooms · {formatCentavos(charged.reduce((s, c) => s + (c.amountCentavos ?? 0), 0))} · {charged.filter((c) => c.emailedAt).length} emailed
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
