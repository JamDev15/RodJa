import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ElectricBillSheet } from "@/components/collections/electric-bill-sheet";
import { currentActor } from "@/lib/collections/actor";
import { todayIn } from "@/lib/collections/calendar";
import { billSheetView } from "@/lib/collections/electric";
import { formatCentavos } from "@/lib/collections/money";
import { prisma } from "@/lib/prisma";

/** Monthly electric bill for any property: bill ÷ kWh, each room's old/new reading. */
export default async function PropertyElectricityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await currentActor();
  if (!actor || actor.kind !== "ADMIN") redirect("/login");
  const property = await prisma.property.findFirst({ where: { id, accountId: actor.accountId }, include: { billingProfile: true } });
  if (!property) notFound();
  const statementMode = !!property.billingProfile?.enabled;
  const unit = property.billingProfile?.electricUnitLabel ?? "kWh";
  const today = todayIn(property.billingProfile?.timezone ?? "Asia/Manila");
  const [y, mo] = today.split("-").map(Number);
  const lastMonth = mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`;
  const [rooms, bills] = await Promise.all([
    billSheetView(actor, id),
    prisma.electricBill.findMany({ where: { propertyId: id }, orderBy: { createdAt: "desc" }, take: 12, include: { charges: { select: { status: true, amountCentavos: true, emailedAt: true } } } }),
  ]);

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        <Link href={`/dashboard/properties/${id}`} className="rounded-lg p-1.5 text-th-muted hover:bg-th-raised hover:text-th-ink" aria-label="Back to property">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-th-ink">Electric bill · {property.name}</h1>
          <p className="text-sm text-th-muted">
            Type the main bill and each room&apos;s new reading. Rate = bill ÷ {unit}; each room pays (new − old) × rate, exact to the centavo.{" "}
            {statementMode ? "Amounts go on each tenant's next statement." : "Amounts go in the Electric column of each tenant's Monthly Bill Tracker and show on your dashboard."}
          </p>
        </div>
      </div>

      {rooms.length === 0 ? (
        <p className="rounded-xl border border-th-line bg-th-surface p-4 text-sm text-th-muted">Add units to this property first.</p>
      ) : (
        <ElectricBillSheet propertyId={id} rooms={rooms} unit={unit} defaultMonth={lastMonth} today={today} mode={statementMode ? "STATEMENT" : "LEDGER"} />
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
