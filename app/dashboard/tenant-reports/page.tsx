import Link from "next/link";
import { Download, Search } from "lucide-react";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { matchesTenant, searchWords } from "@/lib/tenant-search";
import { SendStatementButton } from "./send-statement-button";

const input = "min-w-0 rounded-lg border border-th-line bg-th-surface px-3 py-2 text-base sm:text-sm text-th-ink focus:border-th-accent focus:outline-none";

/**
 * One tenant's full statement of account (every bill, payment and balance):
 * download it as PDF or Excel, or email the PDF to the tenant.
 */
export default async function TenantReportsPage({ searchParams }: { searchParams: Promise<{ q?: string; propertyId?: string; show?: string }> }) {
  const sp = await searchParams;
  const session = await auth();
  const user = session?.user as { accountId?: string; role?: string } | undefined;
  const accountId = user?.accountId;
  if (!accountId || (user?.role !== "LANDLORD" && user?.role !== "STAFF")) {
    return <p className="text-sm text-th-muted">Only the office can open tenant reports.</p>;
  }
  const q = (sp.q ?? "").trim().slice(0, 80);
  const words = searchWords(q);
  const movedOut = sp.show === "all";

  const [properties, tenants] = await Promise.all([
    prisma.property.findMany({ where: { accountId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.tenant.findMany({
      where: {
        deletedAt: null,
        ...(movedOut ? {} : { isActive: true }),
        unit: { property: { accountId, ...(sp.propertyId ? { id: sp.propertyId } : {}) } },
      },
      include: { unit: { include: { property: { select: { name: true } } } } },
      orderBy: [{ unit: { property: { name: "asc" } } }, { unit: { unitNumber: "asc" } }, { name: "asc" }],
      take: 1000,
    }),
  ]);
  const shown = words.length
    ? tenants.filter((t) => matchesTenant(words, { name: t.name, phone: t.phone, unitNumber: t.unit.unitNumber, propertyName: t.unit.property.name }))
    : tenants;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-th-ink">Tenant reports</h1>
        <p className="mt-1 text-sm text-th-muted">
          Each tenant&apos;s statement of account: every bill, payment and balance since they moved in. Download it, or email the PDF to the tenant.
        </p>
      </div>

      <form className="flex flex-wrap gap-2">
        <div className="relative min-w-0 basis-full sm:basis-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-th-faint" />
          <input type="search" name="q" defaultValue={q} placeholder="Room 1, tenant name or phone" aria-label="Search tenants"
            className={`${input} w-full pl-9`} />
        </div>
        {properties.length > 1 && (
          <select name="propertyId" defaultValue={sp.propertyId ?? ""} className={input} aria-label="Property">
            <option value="">All properties</option>
            {properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        <select name="show" defaultValue={movedOut ? "all" : ""} className={input} aria-label="Which tenants">
          <option value="">Current tenants</option>
          <option value="all">Include moved-out tenants</option>
        </select>
        <button type="submit" className="rounded-lg bg-th-brand px-4 py-2 text-sm text-th-on-brand hover:bg-th-brand-hover">Search</button>
        {(q || sp.propertyId || movedOut) && (
          <Link href="/dashboard/tenant-reports" className="rounded-lg border border-th-line px-4 py-2 text-sm text-th-muted hover:text-th-ink">Show all</Link>
        )}
      </form>

      {shown.length === 0 ? (
        <p className="rounded-xl border border-th-line bg-th-surface p-6 text-center text-sm text-th-muted">No tenants found.</p>
      ) : (
        <ul className="divide-y divide-th-line rounded-xl border border-th-line bg-th-surface">
          {shown.map((t) => (
            <li key={t.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <Link href={`/dashboard/tenants/${t.id}`} className="font-medium text-th-ink hover:underline">{t.name}</Link>
                <p className="text-xs text-th-muted">
                  {t.unit.property.name} · Unit {t.unit.unitNumber}{!t.isActive ? " · moved out" : ""}{t.email ? ` · ${t.email}` : ""}
                </p>
              </div>
              <div className="flex flex-wrap items-start gap-2">
                <a href={`/api/tenants/${t.id}/statement?format=pdf`} download
                  className="inline-flex items-center gap-1.5 rounded-lg border border-th-line px-3 py-1.5 text-sm font-medium text-th-ink hover:bg-th-raised">
                  <Download className="h-4 w-4" /> PDF
                </a>
                <a href={`/api/tenants/${t.id}/statement?format=xlsx`} download
                  className="inline-flex items-center gap-1.5 rounded-lg border border-th-line px-3 py-1.5 text-sm font-medium text-th-ink hover:bg-th-raised">
                  <Download className="h-4 w-4" /> Excel
                </a>
                <SendStatementButton tenantId={t.id} tenantName={t.name} email={t.email} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-th-faint">
        Sending emails the PDF only. The Excel file has every record kept about the tenant, so it stays with you. Sent statements appear in Message History.
      </p>
    </div>
  );
}
