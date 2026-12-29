import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { Plus, Users } from "lucide-react";
import { RestoreTenantButton, PurgeTenantButton, PurgeAllButton, DeleteSavedStatementButton } from "./trash-buttons";
import { StatementLinks } from "@/components/dashboard/statement-downloads";
import { savedStatements } from "@/lib/tenant-archive";
import { TenantsTable } from "./tenants-table";
import { formatDate } from "@/lib/utils";

type View = "current" | "moved-out" | "deleted";

export default async function TenantsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view: raw } = await searchParams;
  const view: View = raw === "moved-out" || raw === "deleted" ? raw : "current";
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
  const inactive = shown.filter((t) => !t.isActive).sort((a, b) => (b.moveOutDate?.getTime() ?? 0) - (a.moveOutDate?.getTime() ?? 0));
  const saved = await savedStatements(accountId);
  const list = view === "moved-out" ? inactive : active;
  const tabs: { view: View; label: string; count: number }[] = [
    { view: "current", label: "Current", count: active.length },
    { view: "moved-out", label: "Moved out", count: inactive.length },
    { view: "deleted", label: "Deleted", count: deleted.length + saved.length },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-th-ink">Tenants</h1>
          <p className="text-th-muted text-sm mt-1">{active.length} active · {inactive.length} moved out · Select a tenant to view bills, payments and details.</p>
        </div>
        <Link
          href="/dashboard/tenants/new"
          className="flex items-center gap-2 rounded-lg bg-th-brand px-4 py-2 text-sm font-medium text-th-on-brand hover:bg-th-brand-hover transition-colors"
        >
          <Plus className="h-4 w-4" />
          Add Tenant
        </Link>
      </div>

      <nav className="inline-flex max-w-full gap-1 overflow-x-auto rounded-lg border border-th-line bg-th-surface p-1 text-sm" aria-label="Which tenants">
        {tabs.map((t) => (
          <Link key={t.view} href={t.view === "current" ? "/dashboard/tenants" : `/dashboard/tenants?view=${t.view}`} aria-current={t.view === view ? "page" : undefined}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 font-medium ${t.view === view ? "bg-th-brand text-th-on-brand" : "text-th-muted hover:text-th-ink"}`}>
            {t.label} ({t.count})
          </Link>
        ))}
      </nav>

      {view === "current" && tenants.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-th-line py-16 text-center">
          <Users className="h-12 w-12 text-th-faint mb-4" />
          <p className="text-th-muted font-medium">No tenants yet</p>
          <p className="text-th-faint text-sm mb-4">Add your first tenant to get started</p>
          <Link href="/dashboard/tenants/new" className="rounded-lg bg-th-brand px-4 py-2 text-sm text-th-on-brand hover:bg-th-brand-hover">
            Add Tenant
          </Link>
        </div>
      )}

      {view === "moved-out" && (
        <p className="text-sm text-th-muted">Everything about these tenants is kept: bills, payments, contracts, readings and files. Download their statement of account anytime.</p>
      )}
      {view !== "deleted" && list.length === 0 && tenants.length > 0 && (
        <p className="rounded-xl border border-dashed border-th-line py-10 text-center text-sm text-th-muted">
          {view === "moved-out" ? "No one has moved out yet. Tenants appear here once their move-out is completed." : "No current tenants."}
        </p>
      )}
      {view !== "deleted" && list.length > 0 && (
        <TenantsTable
          key={view}
          movedOut={view === "moved-out"}
          rows={list.map((t) => ({
            id: t.id,
            name: t.name,
            unit: `${t.unit.property.name} – ${t.unit.unitNumber}`,
            unitNumber: t.unit.unitNumber,
            propertyName: t.unit.property.name,
            phone: t.phone,
            moveIn: formatDate(t.moveInDate),
            moveOut: t.moveOutDate ? formatDate(t.moveOutDate) : "No date recorded",
            isActive: t.isActive,
            lastPayment: t.payments[0] ? { month: t.payments[0].month, status: t.payments[0].status } : null,
          }))}
        />
      )}

      {view === "deleted" && (
        <>
          <section className="space-y-2">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="font-semibold text-th-ink">Deleted tenants</h2>
                <p className="text-sm text-th-muted">Their records are all kept. Restore brings them back exactly as they were. Delete permanently erases everything except a final statement.</p>
              </div>
              {isOwner && deleted.length > 1 && <PurgeAllButton count={deleted.length} />}
            </div>
            {deleted.length === 0 ? <p className="text-sm text-th-faint">None.</p> : (
              <ul className="divide-y divide-th-line rounded-xl border border-th-line bg-th-surface">
                {deleted.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                    <span className="min-w-0 space-y-1">
                      <span className="block">
                        <Link href={`/dashboard/tenants/${t.id}`} className="font-medium text-th-ink hover:text-th-accent">{t.name}</Link>
                        <span className="text-th-muted"> · {t.unit.property.name} – {t.unit.unitNumber} · deleted {formatDate(t.deletedAt!)}</span>
                      </span>
                      <StatementLinks tenantId={t.id} />
                    </span>
                    <span className="flex flex-wrap gap-2">
                      <RestoreTenantButton tenantId={t.id} name={t.name} />
                      {isOwner && <PurgeTenantButton tenantId={t.id} name={t.name} />}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-th-ink">Saved statements</h2>
            <p className="text-sm text-th-muted">The final statement of account of each tenant you deleted permanently.</p>
            {saved.length === 0 ? <p className="text-sm text-th-faint">None yet.</p> : (
              <ul className="divide-y divide-th-line rounded-xl border border-th-line bg-th-surface">
                {saved.map((f) => (
                  <li key={f.pdfId ?? f.xlsxId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                    <span className="min-w-0"><span className="font-medium text-th-ink">{f.name}</span><span className="text-th-muted"> · saved {formatDate(f.savedAt)}</span></span>
                    <span className="flex flex-wrap items-center gap-3">
                      {f.pdfId && <a href={`/api/files/${f.pdfId}`} target="_blank" rel="noopener noreferrer" className="font-medium text-th-accent hover:underline">PDF</a>}
                      {f.xlsxId && <a href={`/api/files/${f.xlsxId}`} className="font-medium text-th-accent hover:underline">Excel</a>}
                      {isOwner && <DeleteSavedStatementButton name={f.name} ids={[f.pdfId, f.xlsxId].filter((x): x is string => !!x)} />}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

