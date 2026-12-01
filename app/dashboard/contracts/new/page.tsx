import Link from "next/link";
import { ArrowLeft, FileUp, PenLine } from "lucide-react";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ContractEditor } from "../contract-editor";
import { loadTenantOptions } from "../tenant-options";
import { UploadContractForm } from "../upload-form";

export default async function NewContractPage({ searchParams }: { searchParams: Promise<{ tenantId?: string; mode?: string }> }) {
  const { tenantId, mode } = await searchParams;
  const upload = mode === "upload";
  const session = await auth();
  const accountId = (session?.user as any)?.accountId as string;

  const [account, tenants] = await Promise.all([
    prisma.account.findUnique({ where: { id: accountId }, select: { ownerName: true, name: true } }),
    loadTenantOptions(accountId),
  ]);

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center gap-3">
        <Link href="/dashboard/contracts" className="rounded-lg p-1.5 hover:bg-th-raised text-th-muted hover:text-th-ink"><ArrowLeft className="h-5 w-5" /></Link>
        <div>
          <h1 className="text-2xl font-bold text-th-ink">New contract</h1>
          <p className="text-th-muted text-sm">Write it here from a lease template, or upload your own PDF.</p>
        </div>
      </div>
      <nav className="inline-flex rounded-lg border border-th-line bg-th-surface p-1 text-sm" aria-label="How to create the contract">
        {[
          { href: `/dashboard/contracts/new${tenantId ? `?tenantId=${tenantId}` : ""}`, label: "Write it here", icon: PenLine, on: !upload },
          { href: `/dashboard/contracts/new?mode=upload${tenantId ? `&tenantId=${tenantId}` : ""}`, label: "Upload PDF", icon: FileUp, on: upload },
        ].map((t) => (
          <Link key={t.label} href={t.href} aria-current={t.on ? "page" : undefined}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium ${t.on ? "bg-th-brand text-th-on-brand" : "text-th-muted hover:text-th-ink"}`}>
            <t.icon className="h-4 w-4" />{t.label}
          </Link>
        ))}
      </nav>
      {tenants.length === 0 ? (
        <p className="text-sm text-th-muted">Add a tenant first, then come back to create their contract.</p>
      ) : upload ? (
        <UploadContractForm tenants={tenants} preselectTenantId={tenants.some((t) => t.id === tenantId) ? tenantId : undefined} />
      ) : (
        <ContractEditor
          key={tenantId ?? "new"}
          tenants={tenants}
          owner={{ ownerName: account?.ownerName ?? "", businessName: account?.name ?? "" }}
          initial={{ tenantId: "", title: "", body: "", startDate: "", endDate: "", monthlyRent: "", deposit: "" }}
          preselectTenantId={tenants.some((t) => t.id === tenantId) ? tenantId : undefined}
        />
      )}
    </div>
  );
}
