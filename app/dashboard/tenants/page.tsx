import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { Plus, Users, Trash2 } from "lucide-react";
import { RestoreTenantButton, PurgeTenantButton, PurgeAllButton } from "./trash-buttons";
import { TenantsTable } from "./tenants-table";
import { formatDate } from "@/lib/utils";

export default async function TenantsPage() {
  const session = await auth();
  const isOwner = (session?.user as { role?: string } | undefined)?.role === "LANDLORD";
  const accountId = (session?.user as any)?.accountId;

  const tenants = await prisma.tenant.findMany({
    where: { unit: { property: { accountId } } },
    include: {
      unit: { include: { property: true } },
      payments: { orderBy: { dueDate: "desc" }, take: 1 },
    },
    orderBy: { createdAt: "desc" },
  });

  const deleted = tenants.filter((t) => t.deletedAt);
  const shown = tenants.filter((t) => !t.deletedAt);
  const active = shown.filter((t) => t.isActive);
  const inactive = shown.filter((t) => !t.isActive);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-th-ink">Tenants</h1>
          <p className="text-th-muted text-sm mt-1">{active.length} active · {inactive.length} past</p>
        </div>
        <Link
          href="/dashboard/tenants/new"
          className="flex items-center gap-2 rounded-lg bg-th-brand px-4 py-2 text-sm font-medium text-th-on-brand hover:bg-th-brand-hover transition-colors"
        >
          <Plus className="h-4 w-4" />
          Add Tenant
        </Link>
      </div>

      {tenants.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-th-line py-16 text-center">
          <Users className="h-12 w-12 text-th-faint mb-4" />
          <p className="text-th-muted font-medium">No tenants yet</p>
          <p className="text-th-faint text-sm mb-4">Add your first tenant to get started</p>
          <Link href="/dashboard/tenants/new" className="rounded-lg bg-th-brand px-4 py-2 text-sm text-th-on-brand hover:bg-th-brand-hover">
            Add Tenant
          </Link>
        </div>
      )}

      {shown.length > 0 && (
        <TenantsTable
          rows={shown.map((t) => ({
            id: t.id,
            name: t.name,
            unit: `${t.unit.property.name} – ${t.unit.unitNumber}`,
            unitNumber: t.unit.unitNumber,
            propertyName: t.unit.property.name,
            phone: t.phone,
            moveIn: formatDate(t.moveInDate),
            isActive: t.isActive,
            lastPayment: t.payments[0] ? { month: t.payments[0].month, status: t.payments[0].status } : null,
          }))}
        />
      )}

      {deleted.length > 0 && (
        <details className="rounded-xl border border-th-line bg-th-surface">
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-th-muted">
            <Trash2 className="mr-1.5 inline h-4 w-4" />Deleted tenants ({deleted.length})
          </summary>
          <ul className="divide-y divide-th-line border-t border-th-line">
            {deleted.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <span className="min-w-0">
                  <Link href={`/dashboard/tenants/${t.id}`} className="font-medium text-th-ink hover:text-th-accent">{t.name}</Link>
                  <span className="text-th-muted"> · {t.unit.property.name} – {t.unit.unitNumber} · deleted {formatDate(t.deletedAt!)}</span>
                </span>
                <span className="flex flex-wrap gap-2">
                  <RestoreTenantButton tenantId={t.id} name={t.name} />
                  {isOwner && <PurgeTenantButton tenantId={t.id} name={t.name} />}
                </span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-3">
            <p className="text-xs text-th-faint">Their bills, payments and contracts are kept. Restore brings them back exactly as they were. Delete permanently erases them and all their records for good.</p>
            {isOwner && deleted.length > 1 && <PurgeAllButton count={deleted.length} />}
          </div>
        </details>
      )}
    </div>
  );
}
