import { prisma } from "@/lib/prisma";
import { formatDate } from "@/lib/utils";
import { AdminPurgeButton } from "./purge-button";

/** Platform admin: every tenant owners have deleted, across all accounts. */
export default async function AdminDeletedTenantsPage() {
  const tenants = await prisma.tenant.findMany({
    where: { deletedAt: { not: null } },
    orderBy: [{ unit: { property: { account: { name: "asc" } } } }, { deletedAt: "desc" }],
    select: {
      id: true, name: true, deletedAt: true,
      unit: { select: { unitNumber: true, property: { select: { name: true, account: { select: { name: true, email: true } } } } } },
      _count: { select: { payments: true, ledger: true, invoices: true, contracts: true } },
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-th-ink">Deleted tenants</h1>
          <p className="mt-1 text-sm text-th-muted">
            {tenants.length} tenant{tenants.length === 1 ? "" : "s"} that owners deleted. Owners can still restore these. Deleting permanently erases them and all their records for good.
          </p>
        </div>
        <AdminPurgeButton label="Delete all permanently" count={tenants.length} />
      </div>

      {tenants.length === 0 ? (
        <p className="rounded-xl border border-dashed border-th-line py-12 text-center text-sm text-th-muted">No deleted tenants in any account.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-th-line bg-th-surface">
          <table className="w-full text-sm">
            <thead className="bg-th-raised text-left text-xs text-th-muted">
              <tr>
                <th className="px-4 py-2 font-medium">Tenant</th>
                <th className="px-4 py-2 font-medium">Account</th>
                <th className="px-4 py-2 font-medium">Deleted</th>
                <th className="px-4 py-2 font-medium">Records that will be erased</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-th-line">
              {tenants.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-2"><span className="text-th-ink">{t.name}</span><span className="block text-xs text-th-muted">{t.unit.property.name} · Unit {t.unit.unitNumber}</span></td>
                  <td className="px-4 py-2"><span className="text-th-ink">{t.unit.property.account.name}</span><span className="block text-xs text-th-muted">{t.unit.property.account.email}</span></td>
                  <td className="whitespace-nowrap px-4 py-2 text-th-muted">{formatDate(t.deletedAt!)}</td>
                  <td className="px-4 py-2 text-xs text-th-muted">{t._count.payments} payments · {t._count.ledger} bill months · {t._count.invoices} invoices/receipts · {t._count.contracts} contracts</td>
                  <td className="px-4 py-2 text-right"><AdminPurgeButton ids={[t.id]} label="Delete" count={1} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
