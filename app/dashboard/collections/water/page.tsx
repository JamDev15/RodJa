import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/collections/action-form";
import { Money, Pill, Section, SubNav } from "@/components/collections/bits";
import { PropertyPicker } from "@/components/collections/property-picker";
import { UtilityHistoryDownloads, UtilityHistoryPagination, utilityHistoryPage } from "@/components/collections/utility-history-downloads";
import { MonthlyWaterEntry } from "@/components/collections/monthly-water-entry";
import { waterReadingSource } from "@/lib/collections/monthly-water";
import { waterCharge } from "@/lib/collections/water-billing-math";
import { formatDateOnly, formatMonth, fromDbDate, todayIn } from "@/lib/collections/calendar";
import { meterEntryView } from "@/lib/collections/meters";
import { adminPageContext } from "@/lib/collections/page-context";
import { getProfile } from "@/lib/collections/profile";
import { prisma } from "@/lib/prisma";
import { accountHasAdvancedBilling, rulesFor } from "@/lib/collections/advanced";
import { baselineOverview } from "@/lib/collections/baselines";
import { FileLink } from "@/components/collections/bits";
import { UploadForm } from "@/components/collections/upload-form";

export default async function WaterPage({ searchParams }: { searchParams: Promise<{ propertyId?: string; historyPage?: string }> }) {
  const sp = await searchParams;
  const { actor, properties, propertyId } = await adminPageContext(sp.propertyId);
  if (!propertyId) redirect("/dashboard/collections");
  const profile = await getProfile(propertyId);
  const canSetUp = profile ? await accountHasAdvancedBilling(profile.accountId) : false;
  const view = await meterEntryView(actor, propertyId);
  const rules = await rulesFor(profile);
  const thisMonth = todayIn(profile?.timezone ?? "Asia/Manila").slice(0, 7);
  const baselines = rules.on ? await baselineOverview(actor, propertyId, thisMonth) : [];
  const historyPage = utilityHistoryPage(sp.historyPage);
  const pageSize = 60;
  const [proposals, readingPage] = await Promise.all([
    prisma.waterExcessProposal.findMany({ where: { propertyId }, include: { reading: { include: { unit: { select: { unitNumber: true } } } } }, orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.meterReading.findMany({ where: { propertyId }, include: { unit: { select: { unitNumber: true } } }, orderBy: [{ readingDate: "desc" }, { createdAt: "desc" }, { id: "desc" }], skip: (historyPage - 1) * pageSize, take: pageSize + 1 }),
  ]);
  const readings = readingPage.slice(0, pageSize);
  const tenantNames = new Map((await prisma.tenant.findMany({ where: { id: { in: proposals.map((p) => p.tenantId).filter((x): x is string => !!x) } }, select: { id: true, name: true } })).map((t) => [t.id, t.name]));
  const monthlyCharges = await prisma.charge.findMany({
    where: { accountId: actor.accountId, propertyId, sourceKey: { in: readings.filter((r) => r.billingMonth).map((r) => waterReadingSource(r.id)) } },
    select: { sourceId: true, statementId: true, status: true },
  });
  const trackerRows = await prisma.monthlyLedger.findMany({
    where: { id: { in: readings.flatMap((r) => r.trackerLedgerId ?? []) }, tenant: { unit: { property: { accountId: actor.accountId } } } },
    select: { id: true, tenantId: true },
  });
  const trackerTenants = new Map(trackerRows.map((row) => [row.id, row.tenantId]));
  const chargesByReading = new Map(monthlyCharges.map((charge) => [charge.sourceId, charge]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-th-ink">Water meters</h1>
          <p className="text-sm text-th-muted">Save metered charges to the Water column of the tenant’s Monthly Bill Tracker.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link href="#water-reading-history" className="text-sm font-medium text-th-accent hover:underline">Saved readings</Link>
          <PropertyPicker properties={properties} value={propertyId} />
        </div>
      </div>
      <SubNav propertyId={propertyId} active="water" />

      {rules.on && (
        <Section title="Starting readings (one-time setup)">
          <p className="text-sm text-th-muted">
            Each room needs an approved starting reading with a photo before its water usage can be billed. Approve rooms one at a time; one room never holds up the others. Unpaid water from before the starting reading goes in as an opening balance on the tenant&apos;s page.
          </p>
          <div className="overflow-x-auto rounded-xl border border-th-line">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-th-line bg-th-surface text-left text-th-muted">
                  <th className="px-3 py-2 font-medium">Room</th><th className="px-3 py-2 font-medium">Official starting reading</th><th className="px-3 py-2 font-medium">Waiting for approval</th><th className="px-3 py-2 font-medium">{formatMonth(thisMonth)}</th>
                </tr>
              </thead>
              <tbody>
                {baselines.map((b) => (
                  <tr key={b.unitId} className="border-b border-th-line align-top last:border-0">
                    <td className="px-3 py-2 font-medium text-th-ink">{b.unitNumber}<div className="text-xs text-th-muted">{b.meterId ?? "no meter ID"}</div></td>
                    <td className="px-3 py-2">
                      {b.approved ? <span className="text-th-paid">{b.approved.value} on {formatDateOnly(b.approved.readingDate)}</span> : <span className="text-th-due">Not approved yet — usage isn&apos;t billed</span>}
                      {b.approved?.photoFileId && <div><FileLink id={b.approved.photoFileId} label="Photo" /></div>}
                    </td>
                    <td className="px-3 py-2">
                      {b.pending ? (
                        <div className="space-y-2">
                          <p className="text-th-ink">{b.pending.isCorrection ? "Correction: " : ""}{b.pending.value} on {formatDateOnly(b.pending.readingDate)}{b.pending.notes ? ` · ${b.pending.notes}` : ""}</p>
                          {b.pending.photoFileId && <FileLink id={b.pending.photoFileId} label="Photo" />}
                          <div className="flex flex-wrap gap-2">
                            <ActionForm url={`/api/collections/baselines/${b.pending.id}`} body={{ decision: "APPROVE" }} submitLabel="Approve" variant="success" successMessage="Starting reading approved" />
                            <ActionForm url={`/api/collections/baselines/${b.pending.id}`} body={{ decision: "REJECT" }} toggleLabel="Reject" fields={[{ name: "note", label: "Reason (the caretaker reads it again)", type: "text", required: true }]} submitLabel="Reject" variant="destructive" successMessage="Rejected" />
                          </div>
                        </div>
                      ) : b.meterId ? (
                        <UploadForm
                          url="/api/caretaker/baselines"
                          hidden={{ unitId: b.unitId }}
                          toggleLabel={b.approved ? "Submit a correction" : "Record starting reading"}
                          submitLabel="Submit for approval"
                          successMessage="Submitted"
                          fileField="photo"
                          fileLabel="Photo of the meter"
                          capture="environment"
                          accept="image/jpeg,image/png,image/webp"
                          fields={[
                            { name: "value", label: "Reading", type: "number", required: true, inputMode: "decimal" },
                            { name: "readingDate", label: "Date", type: "date", required: true, defaultValue: todayIn("Asia/Manila") },
                            { name: "readingTime", label: "Time (HH:MM)", type: "text" },
                          ]}
                        />
                      ) : <span className="text-th-faint">{canSetUp ? "Add a meter ID in Setup first" : "No meter ID yet"}</span>}
                    </td>
                    <td className="px-3 py-2">
                      {b.thisMonth ? <span className="text-th-ink">{b.thisMonth.value}{b.thisMonth.usage ? ` (used ${b.thisMonth.usage})` : ""}</span>
                        : b.skip && !b.skip.resolved ? (
                          <div className="space-y-1">
                            <span className="text-th-danger">Skipped: {b.skip.reason}</span>
                            <ActionForm url={`/api/collections/meter-skips/${b.skip.id}`} submitLabel="Mark handled" variant="outline" successMessage="Marked handled" />
                          </div>
                        ) : <span className="text-th-faint">No reading yet</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      <Section title="Monthly readings">
        <MonthlyWaterEntry key={propertyId} view={view} today={todayIn(profile?.timezone ?? "Asia/Manila")} statementEnabled={!!profile?.enabled} />
      </Section>

      <Section title="Saved water readings" id="water-reading-history" action={<UtilityHistoryDownloads propertyId={propertyId} utility="water" />}>
        <p className="text-sm text-th-muted">Downloads include all months.</p>
        {readings.length === 0 && <p className="text-sm text-th-muted">{historyPage === 1 ? "No water readings saved yet." : "No readings on this page."}</p>}
        <div className="overflow-x-auto rounded-xl border border-th-line">
          <table className="w-full min-w-[780px] text-sm">
            <thead>
              <tr className="border-b border-th-line bg-th-surface text-left text-th-muted">
                <th className="px-3 py-2 font-medium">Date</th><th className="px-3 py-2 font-medium">Room</th><th className="px-3 py-2 font-medium">Meter</th>
                <th className="px-3 py-2 text-right font-medium">Previous</th><th className="px-3 py-2 text-right font-medium">Present</th>
                <th className="px-3 py-2 text-right font-medium">Usage</th><th className="px-3 py-2 text-right font-medium">Rate</th>
                <th className="px-3 py-2 text-right font-medium">Amount</th><th className="px-3 py-2 font-medium">Billing</th>
                <th className="px-3 py-2 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {readings.map((r) => {
                const charge = chargesByReading.get(r.id);
                const trackerTenantId = r.trackerLedgerId ? trackerTenants.get(r.trackerLedgerId) : undefined;
                const amount = r.usage != null && r.rateCentavos != null ? waterCharge(r.usage.mul(1000).toNumber(), r.rateCentavos) : null;
                return (
                  <tr key={r.id} id={`water-reading-${r.id}`} className={`border-b border-th-line last:border-0 ${r.status === "VOID" ? "text-th-faint line-through" : "text-th-ink"}`}>
                    <td className="px-3 py-2">{formatDateOnly(fromDbDate(r.readingDate))}{r.billingMonth && <div className="text-xs text-th-muted">{formatMonth(r.billingMonth)} bill</div>}</td>
                    <td className="px-3 py-2">{r.unit.unitNumber}</td>
                    <td className="px-3 py-2">{r.meterId}{r.isMeterReset ? " (new baseline)" : ""}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.previousValue?.toString() ?? (r.usage != null ? r.value.minus(r.usage).toString() : "—")}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.value.toString()}</td>
                    <td className={`px-3 py-2 text-right tabular-nums ${r.overAllowance ? "font-semibold text-th-due" : ""}`}>{r.usage == null ? "—" : `${r.usage} ${view.unitLabel}`}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.rateCentavos == null ? "—" : <><Money c={r.rateCentavos} />/{view.unitLabel}</>}</td>
                    <td className="px-3 py-2 text-right font-medium tabular-nums">{amount == null ? "—" : <Money c={amount} />}</td>
                    <td className="px-3 py-2">
                      {trackerTenantId
                        ? <Link className="text-th-accent underline" href={`/dashboard/tenants/${trackerTenantId}#monthly-bill-tracker`}>On Monthly Bill Tracker</Link>
                        : charge?.statementId
                          ? <Link className="text-th-accent underline" href={`/dashboard/collections/statements/${charge.statementId}`}>{charge.status === "DRAFT" ? "On draft statement" : "On issued statement"}</Link>
                          : r.billingNote ?? (r.trackerLedgerId ? "Tracker row removed." : r.billingMonth && r.status === "ACTIVE" ? "Charge removed from draft." : null)}
                    </td>
                    <td className="px-3 py-2">
                      {r.status === "ACTIVE" && !charge && !r.trackerLedgerId && (
                        <ActionForm url={`/api/collections/readings/${r.id}`} toggleLabel="Void" fields={[{ name: "reason", label: "Reason", type: "text", required: true }]} submitLabel="Void reading" variant="outline" successMessage="Reading voided" />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <UtilityHistoryPagination page={historyPage} hasOlder={readingPage.length > pageSize}
          href={(page) => `/dashboard/collections/water?propertyId=${encodeURIComponent(propertyId)}&historyPage=${page}#water-reading-history`} />
      </Section>

      <Section title="Proposed excess charges">
        <div className="space-y-3">
          {proposals.length === 0 && <p className="text-sm text-th-muted">None.</p>}
          {proposals.map((p) => (
            <div key={p.id} className="rounded-xl border border-th-line bg-th-surface p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-th-ink">
                  Room {p.reading.unit.unitNumber} · {p.tenantId ? tenantNames.get(p.tenantId) : "no tenant on that date"} · used {p.usage.toString()} (allowance {p.allowance.toString()}) → <Money c={p.proposedCentavos} className="font-semibold" />
                </span>
                <span className="flex items-center gap-2">
                  <Pill status={p.status} />
                  {p.chargeId && <span className="text-xs text-th-muted">on a statement</span>}
                </span>
              </div>
              <p className="text-xs text-th-muted">Reading {formatDateOnly(fromDbDate(p.reading.readingDate))}{p.decisionNote ? ` · ${p.decisionNote}` : ""}</p>
              {p.missedInterval && <p className="text-xs text-th-danger">A monthly reading was missed: this usage covers more than one month and can&apos;t be split by month. Bill only a documented amount with its basis, or reject.</p>}
              {p.status === "PENDING" && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {p.missedInterval ? (
                    <ActionForm url={`/api/collections/proposals/${p.id}`} body={{ decision: "APPROVE" }} toggleLabel="Approve a documented amount" fields={[{ name: "adjustedCentavos", label: "Amount to bill (₱)", type: "pesos", required: true }, { name: "note", label: "Basis (contract term, agreement with tenant…)", type: "text", required: true }]} submitLabel="Approve — add to next statement" variant="success" successMessage="Approved" />
                  ) : (
                  <ActionForm url={`/api/collections/proposals/${p.id}`} body={{ decision: "APPROVE" }} submitLabel="Approve — add to next statement" variant="success" successMessage="Approved" />
                  )}
                  <ActionForm url={`/api/collections/proposals/${p.id}`} body={{ decision: "REJECT" }} toggleLabel="Reject" fields={[{ name: "note", label: "Reason", type: "text", required: true }]} submitLabel="Reject" variant="destructive" successMessage="Rejected" />
                </div>
              )}
            </div>
          ))}
        </div>
      </Section>

    </div>
  );
}
