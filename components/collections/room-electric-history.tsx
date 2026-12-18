import Link from "next/link";
import { ActionForm } from "@/components/collections/action-form";
import { Money, Section } from "@/components/collections/bits";
import { UtilityHistoryDownloads, UtilityHistoryPagination } from "@/components/collections/utility-history-downloads";
import { formatDateOnly, formatMonth, fromDbDate } from "@/lib/collections/calendar";
import { prisma } from "@/lib/prisma";

const PAGE_SIZE = 60;

/** Every saved electric reading, laid out like Saved water readings. Includes bills saved with the main-bill sheet. */
export async function RoomElectricHistory({ accountId, propertyId, unit, page }: { accountId: string; propertyId: string; unit: string; page: number }) {
  const found = await prisma.electricReading.findMany({
    where: { accountId, propertyId },
    orderBy: [{ readingDate: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
    include: { unit: { select: { unitNumber: true } }, charge: { include: { bill: { select: { billingMonth: true } } } } },
  });
  const readings = found.slice(0, PAGE_SIZE);
  const [tenants, posted] = await Promise.all([
    prisma.tenant.findMany({
      where: { id: { in: readings.flatMap((r) => r.charge?.tenantId ?? []) }, unit: { property: { accountId } } },
      select: { id: true, name: true },
    }),
    prisma.charge.findMany({
      where: { id: { in: readings.flatMap((r) => r.charge?.chargeId ?? []) }, accountId, propertyId },
      select: { id: true, statementId: true },
    }),
  ]);
  const tenantNames = new Map(tenants.map((t) => [t.id, t.name]));
  const statementIds = new Map(posted.map((c) => [c.id, c.statementId]));

  return (
    <Section title="Saved electric readings" id="saved-electric-bills" action={<UtilityHistoryDownloads propertyId={propertyId} utility="electric" />}>
      <p className="text-sm text-th-muted">Downloads include all months.</p>
      {readings.length === 0 && <p className="text-sm text-th-muted">{page === 1 ? "No electric readings saved yet." : "No readings on this page."}</p>}
      {readings.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-th-line">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-b border-th-line bg-th-surface text-left text-th-muted">
                <th className="px-3 py-2 font-medium">Date</th><th className="px-3 py-2 font-medium">Room</th><th className="px-3 py-2 font-medium">Tenant</th>
                <th className="px-3 py-2 text-right font-medium">Previous</th><th className="px-3 py-2 text-right font-medium">Present</th>
                <th className="px-3 py-2 text-right font-medium">Usage</th><th className="px-3 py-2 text-right font-medium">Rate</th>
                <th className="px-3 py-2 text-right font-medium">Amount</th><th className="px-3 py-2 font-medium">Billing</th>
                <th className="px-3 py-2 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {readings.map((r) => {
                const c = r.charge;
                const billed = c?.status === "APPROVED";
                const month = c?.ledgerMonth ?? c?.bill?.billingMonth ?? /^Bill (\d{4}-\d{2})$/.exec(r.notes ?? "")?.[1];
                const tenantName = c?.tenantId ? tenantNames.get(c.tenantId) : null;
                const statementId = c?.chargeId ? statementIds.get(c.chargeId) : null;
                return (
                  <tr key={r.id} className={`border-b border-th-line last:border-0 ${r.status === "VOID" ? "text-th-faint line-through" : "text-th-ink"}`}>
                    <td className="px-3 py-2">{formatDateOnly(fromDbDate(r.readingDate))}{month && <div className="text-xs text-th-muted">{formatMonth(month)} bill</div>}</td>
                    <td className="px-3 py-2">{r.unit.unitNumber}</td>
                    <td className="px-3 py-2">{tenantName ?? "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.usage == null ? "—" : r.value.minus(r.usage).toString()}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.value.toString()}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.usage == null ? "—" : `${r.usage} ${unit}`}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{c?.rate == null ? "—" : `₱${c.rate}/${unit}`}</td>
                    <td className="px-3 py-2 text-right font-medium tabular-nums">{billed && c.amountCentavos != null ? <Money c={c.amountCentavos} /> : "—"}</td>
                    <td className="px-3 py-2">
                      {!c ? r.usage == null ? "Starting reading" : null
                        : c.status === "PENDING" ? "Waiting for approval"
                        : !billed ? c.decisionNote ?? "Not billed"
                        : c.ledgerMonth ? <Link className="text-th-accent underline" href={`/dashboard/tenants/${c.tenantId}#monthly-bill-tracker`}>On Monthly Bill Tracker</Link>
                        : statementId ? <Link className="text-th-accent underline" href={`/dashboard/collections/statements/${statementId}`}>On statement</Link>
                        : "Queued for next statement"}
                    </td>
                    <td className="px-3 py-2">
                      {r.status === "ACTIVE" && !c?.ledgerMonth && !c?.chargeId && (
                        <ActionForm url="/api/collections/electric" body={{ action: "void", readingId: r.id }} toggleLabel="Void" fields={[{ name: "reason", label: "Reason", type: "text", required: true }]} submitLabel="Void reading" variant="outline" successMessage="Reading voided" />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <UtilityHistoryPagination page={page} hasOlder={found.length > PAGE_SIZE}
        href={(p) => `/dashboard/collections/electric-bill?propertyId=${encodeURIComponent(propertyId)}&historyPage=${p}#saved-electric-bills`} />
    </Section>
  );
}
