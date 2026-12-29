import { redirect } from "next/navigation";
import Link from "next/link";
import { usesPerRoomElectric } from "@/lib/collections/electric-per-room";
import { ActionForm } from "@/components/collections/action-form";
import { Money, Pill, Section, SubNav } from "@/components/collections/bits";
import { PropertyPicker } from "@/components/collections/property-picker";
import { MeterEntry } from "@/components/collections/meter-entry";
import { formatDateOnly, fromDbDate, todayIn } from "@/lib/collections/calendar";
import { billSheetView, electricEntryView } from "@/lib/collections/electric";
import { ElectricBillSheet } from "@/components/collections/electric-bill-sheet";
import { adminPageContext } from "@/lib/collections/page-context";
import { getProfile } from "@/lib/collections/profile";
import { accountHasAdvancedBilling } from "@/lib/collections/advanced";
import { prisma } from "@/lib/prisma";

export default async function ElectricityPage({ searchParams }: { searchParams: Promise<{ propertyId?: string }> }) {
  const sp = await searchParams;
  const { actor, properties, propertyId } = await adminPageContext(sp.propertyId);
  if (!propertyId) redirect("/dashboard/collections");
  const profile = await getProfile(propertyId);
  const canSetUp = profile ? await accountHasAdvancedBilling(profile.accountId) : false;
  if (!profile) redirect(`/dashboard/collections/electric-bill?propertyId=${encodeURIComponent(propertyId)}`);
  const unit = profile.electricUnitLabel;
  const today = todayIn(profile.timezone);
  const [y, mo] = today.split("-").map(Number);
  const lastMonth = mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`;
  // The main Electric bill page is the single place for the shared bill
  // sheet when it supports this property. Keep the legacy meter tools for
  // individual readings and approval, and preserve special billing modes.
  // The canonical sheet supports both statement and Monthly Bill Tracker billing.
  const useMainElectricPage = !profile.vecoEnabled && !usesPerRoomElectric(actor.accountId);
  const [view, sheet, charges, bills] = await Promise.all([
    electricEntryView(actor, propertyId),
    useMainElectricPage ? Promise.resolve([]) : billSheetView(actor, propertyId),
    prisma.electricCharge.findMany({
      where: { propertyId },
      include: { reading: { include: { unit: { select: { unitNumber: true } } } } },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 80,
    }),
    useMainElectricPage ? Promise.resolve([]) : prisma.electricBill.findMany({ where: { propertyId }, orderBy: { createdAt: "desc" }, take: 6, include: { charges: { select: { status: true, amountCentavos: true, emailedAt: true } } } }),
  ]);
  const tenantNames = new Map(
    (await prisma.tenant.findMany({ where: { id: { in: charges.map((c) => c.tenantId).filter((x): x is string => !!x) } }, select: { id: true, name: true } })).map((t) => [t.id, t.name]),
  );
  const pending = charges.filter((c) => c.status === "PENDING");
  const billable = pending.filter((c) => c.tenantId);
  const totalUsage = billable.reduce((s, c) => s + Number(c.usage), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-th-ink">Electricity</h1>
          <p className="text-sm text-th-muted">
            Billed by room sub-meter: (this reading − last reading) × the rate you type. Nothing is billed until you approve it.
          </p>
        </div>
        <PropertyPicker properties={properties} value={propertyId} />
      </div>
      <SubNav propertyId={propertyId} active="electricity" />
      {!profile.electricSubmeterEnabled && (
        <p className="rounded-lg border border-th-due/30 bg-th-due-soft p-3 text-sm text-th-due">Electricity sub-meter billing is off.{canSetUp ? " Turn it on in Setup (Custom setup style)." : ""}</p>
      )}

      {useMainElectricPage ? (
        <Section title="Monthly electric bill">
          <p className="text-sm text-th-muted">Enter the building bill, split it by room and review saved bills in one place.</p>
          <Link href={`/dashboard/collections/electric-bill?propertyId=${encodeURIComponent(propertyId)}`} className="inline-block text-sm font-medium text-th-accent hover:underline">Open Electric bill →</Link>
        </Section>
      ) : (
      <Section title="This month's bill">
        <p className="text-sm text-th-muted">Type the main bill and each room&apos;s new reading. Rate = bill ÷ {unit}; each room pays its usage × rate, exact to the centavo.</p>
        <ElectricBillSheet propertyId={propertyId} rooms={sheet} unit={unit} defaultMonth={lastMonth} today={today} statementEnabled key={propertyId} />
        {bills.length > 0 && (
          <ul className="space-y-1 text-sm">
            {bills.map((b) => {
              const charged = b.charges.filter((c) => c.status === "APPROVED");
              return (
                <li key={b.id} className="flex flex-wrap justify-between gap-2 rounded-lg border border-th-line bg-th-surface px-3 py-2">
                  <span className="text-th-ink">
                    {b.billingMonth}: <Money c={b.billAmountCentavos} /> ÷ {b.billKwh.toString()} {unit} = ₱{b.rate.toString()}/{unit}
                  </span>
                  <span className="text-th-muted">
                    {charged.length} rooms · <Money c={charged.reduce((s, c) => s + (c.amountCentavos ?? 0), 0)} /> · {charged.filter((c) => c.emailedAt).length} emailed
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
      )}

      <Section title="Other readings to approve">
        {pending.length === 0 ? (
          <p className="text-sm text-th-muted">Nothing waiting. Enter this month&apos;s readings below; each room&apos;s usage appears here.</p>
        ) : (
          <div className="space-y-3">
            <ul className="divide-y divide-th-line rounded-xl border border-th-line bg-th-surface text-sm">
              {pending.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span className="text-th-ink">
                    Room {c.reading.unit.unitNumber} · {c.tenantId ? tenantNames.get(c.tenantId) : <span className="text-th-due">no tenant on that date</span>} · used{" "}
                    <strong>{c.usage.toString()} {unit}</strong>
                    <span className="block text-xs text-th-muted">Reading {formatDateOnly(fromDbDate(c.reading.readingDate))}</span>
                  </span>
                  <ActionForm url="/api/collections/electric" body={{ action: "reject", id: c.id }} toggleLabel="Reject" fields={[{ name: "note", label: "Reason", type: "text", required: true }]} submitLabel="Reject" variant="destructive" successMessage="Rejected" />
                </li>
              ))}
            </ul>
            {billable.length > 0 && (
              <div className="rounded-xl border border-th-line bg-th-surface p-4">
                <p className="mb-2 text-sm text-th-muted">
                  {`${billable.length} room${billable.length === 1 ? "" : "s"}, ${totalUsage.toLocaleString("en-PH", { maximumFractionDigits: 3 })} ${unit} in total. `}Type this month&apos;s rate; each room is charged its usage × the rate.
                </p>
                <ActionForm
                  url="/api/collections/electric"
                  body={{ action: "approve", propertyId }}
                  submitLabel="Approve and add to next statements"
                  variant="success"
                  successMessage="Electricity charges approved"
                  fields={[{ name: "rate", label: `Rate per ${unit} (₱)`, type: "text", required: true, defaultValue: profile.electricLastRate?.toString() ?? "", placeholder: "e.g. 12.50", hint: "Tip: main electric bill ÷ its kWh. Last approved rate is filled in." }]}
                />
              </div>
            )}
          </div>
        )}
      </Section>

      <Section title="Enter a single reading">
        <MeterEntry view={view} today={today} utility="ELECTRICITY" />
        <p className="text-xs text-th-faint">{canSetUp ? "Add each room's electric sub-meter ID in Setup → Rooms first. " : ""}Caretakers can enter readings too.</p>
      </Section>

      <Section title="History">
        <ul className="space-y-2 text-sm">
          {charges.filter((c) => c.status !== "PENDING").length === 0 && <li className="text-th-muted">None yet.</li>}
          {charges
            .filter((c) => c.status !== "PENDING")
            .map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-th-line bg-th-surface px-3 py-2">
                <span className="text-th-ink">
                  Room {c.reading.unit.unitNumber} · {c.tenantId ? tenantNames.get(c.tenantId) : "—"} · {c.usage.toString()} {unit}
                  {c.rate && <> × ₱{c.rate.toString()} = <Money c={c.amountCentavos ?? 0} className="font-semibold" /></>}
                  <span className="block text-xs text-th-muted">
                    Reading {formatDateOnly(fromDbDate(c.reading.readingDate))}
                    {c.decisionNote ? ` · ${c.decisionNote}` : ""}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <Pill status={c.status} />
                  {c.chargeId && <span className="text-xs text-th-muted">on a statement</span>}
                </span>
              </li>
            ))}
        </ul>
      </Section>
    </div>
  );
}
