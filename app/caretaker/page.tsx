import Link from "next/link";
import { redirect } from "next/navigation";
import { MeterEntry } from "@/components/collections/meter-entry";
import { caretakerPropertyIds, currentActor } from "@/lib/collections/actor";
import { todayIn } from "@/lib/collections/calendar";
import { meterEntryView } from "@/lib/collections/meters";
import { electricEntryView } from "@/lib/collections/electric";
import { prisma } from "@/lib/prisma";
import { ActionForm } from "@/components/collections/action-form";
import { formatDateOnly, fromDbDate } from "@/lib/collections/calendar";
import { accountHasAdvancedBilling } from "@/lib/collections/advanced";
import { baselineOverview } from "@/lib/collections/baselines";
import { CaretakerWalkthrough } from "@/components/collections/caretaker-walkthrough";
import { UploadForm } from "@/components/collections/upload-form";

export default async function CaretakerPage({ searchParams }: { searchParams: Promise<{ propertyId?: string }> }) {
  const sp = await searchParams;
  const actor = await currentActor();
  if (!actor) redirect("/login");
  const ids = actor.kind === "CARETAKER" ? await caretakerPropertyIds(actor) : (await prisma.property.findMany({ where: { accountId: actor.accountId }, select: { id: true } })).map((p) => p.id);
  const properties = await prisma.property.findMany({ where: { id: { in: ids }, billingProfile: { enabled: true } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  if (properties.length === 0) {
    return <p className="rounded-xl border border-th-line bg-th-surface p-6 text-sm text-th-muted">No properties are assigned to you yet. Ask the office to add you.</p>;
  }
  const property = properties.find((p) => p.id === sp.propertyId) ?? properties[0];
  const [view, electric] = await Promise.all([meterEntryView(actor, property.id), electricEntryView(actor, property.id)]);
  const advanced = await accountHasAdvancedBilling(actor.accountId);
  const today = todayIn("Asia/Manila");
  const walkRooms = advanced ? await baselineOverview(actor, property.id, today.slice(0, 7)) : [];
  return (
    <div className="space-y-4">
      {properties.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {properties.map((p) => (
            <Link key={p.id} href={`/caretaker?propertyId=${p.id}`} className={`rounded-lg px-3 py-1.5 text-sm ${p.id === property.id ? "bg-th-brand text-th-on-brand" : "bg-th-surface text-th-muted"}`}>{p.name}</Link>
          ))}
        </div>
      )}
      <h1 className="text-xl font-bold text-th-ink">{property.name}</h1>
      {advanced ? (
        <CaretakerWalkthrough rooms={walkRooms} month={today.slice(0, 7)} today={today} propertyId={property.id} />
      ) : (
        <>
          <h2 className="font-semibold text-th-ink">Water meters</h2>
          <MeterEntry view={view} today={todayIn("Asia/Manila")} />
        </>
      )}
      {electric.enabled && (
        <>
          <h2 className="pt-2 font-semibold text-th-ink">Electric sub-meters</h2>
          <MeterEntry view={electric} today={todayIn("Asia/Manila")} utility="ELECTRICITY" />
        </>
      )}
      <BuildingMeters propertyId={property.id} advanced={advanced} />
    </div>
  );
}

/** Main water / common-area electric meter readings for the building. */
async function BuildingMeters({ propertyId, advanced }: { propertyId: string; advanced: boolean }) {
  const recent = await prisma.masterMeterReading.findMany({ where: { propertyId, status: "ACTIVE" }, orderBy: [{ readingDate: "desc" }, { createdAt: "desc" }], take: 4 });
  const hasWaterBaseline = advanced && (await prisma.masterMeterReading.count({ where: { propertyId, utility: "WATER", isBaseline: true, status: "ACTIVE" } })) > 0;
  return (
    <section className="space-y-2 rounded-xl border border-th-line bg-th-surface p-4">
      <h2 className="font-semibold text-th-ink">Building meters</h2>
      {recent.length > 0 && (
        <ul className="space-y-0.5 text-xs text-th-muted">
          {recent.map((r) => (
            <li key={r.id}>{r.meterLabel}: {r.value.toString()} on {formatDateOnly(fromDbDate(r.readingDate))}</li>
          ))}
        </ul>
      )}
      {advanced && !hasWaterBaseline && (
        <UploadForm
          url="/api/caretaker/master-baselines"
          hidden={{ propertyId, utility: "WATER", readingDate: todayIn("Asia/Manila") }}
          toggleLabel="Unang basa sa MCWD main meter (may litrato)"
          submitLabel="Ipadala"
          successMessage="Na-save"
          fileField="photo"
          fileLabel="Litrato sa main meter"
          capture="environment"
          accept="image/jpeg,image/png,image/webp"
          large
          fields={[{ name: "value", label: "Numero sa metro", type: "number", required: true, inputMode: "decimal" }]}
        />
      )}
      <ActionForm
        url="/api/caretaker/master-readings"
        body={{ propertyId }}
        toggleLabel="Enter a building meter reading"
        submitLabel="Save reading"
        successMessage="Reading saved"
        fields={[
          { name: "utility", label: "Meter", type: "select", options: [{ value: "WATER", label: "Main water meter" }, { value: "ELECTRICITY", label: "Common-area electric meter" }] },
          { name: "value", label: "Reading", type: "text", required: true },
          { name: "readingDate", label: "Date", type: "date", required: true, defaultValue: todayIn("Asia/Manila") },
          { name: "isMeterReset", label: "Meter was replaced or reset", type: "checkbox" },
        ]}
      />
    </section>
  );
}
