import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Circle, Download } from "lucide-react";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatCurrency, formatDate } from "@/lib/utils";
import { signUrl } from "@/lib/contracts";
import { wordContractNotes } from "@/lib/contract-files";
import { ContractEditor } from "../contract-editor";
import { loadTenantOptions } from "../tenant-options";
import { ContractStatusBadge } from "../status-badge";
import { ContractActions } from "./contract-actions";
import { PdfDraft } from "../pdf-draft";
import { PdfPages } from "@/components/contracts/pdf-pages";
import { BackLink } from "@/components/back-link";

const when = (d: Date) =>
  new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" }).format(d);

export default async function ContractPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const accountId = (session?.user as any)?.accountId as string;

  const contract = await prisma.contract.findFirst({
    where: { id, accountId },
    include: { account: true, tenant: { include: { unit: { include: { property: true } } } } },
  });
  if (!contract) notFound();

  const header = (
    <div className="flex items-start gap-3">
      <BackLink href="/dashboard/contracts" />
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-bold text-th-ink">{contract.title}</h1>
        <p className="text-th-muted text-sm">
          <Link href={`/dashboard/tenants/${contract.tenantId}`} className="hover:text-th-ink">{contract.tenant.name}</Link>
          {" · "}{contract.tenant.unit.property.name} Unit {contract.tenant.unit.unitNumber}
        </p>
      </div>
      <ContractStatusBadge status={contract.status} />
    </div>
  );

  const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

  if (contract.status === "draft" && contract.kind === "pdf") {
    return (
      <div className="space-y-6 max-w-3xl">
        {header}
        <PdfDraft
          ownerName={contract.account.ownerName}
          tenantName={contract.tenant.name}
          wordNotes={wordContractNotes(contract.body)}
          initial={{
            id: contract.id,
            title: contract.title,
            startDate: iso(contract.startDate),
            endDate: iso(contract.endDate),
            monthlyRent: contract.monthlyRent != null ? String(contract.monthlyRent) : "",
            deposit: contract.deposit != null ? String(contract.deposit) : "",
            signEveryPage: contract.signEveryPage,
            pageCount: contract.pageCount ?? 1,
          }}
        />
      </div>
    );
  }

  if (contract.status === "draft") {
    const tenants = await loadTenantOptions(accountId, contract.tenantId);
    return (
      <div className="space-y-6 max-w-3xl">
        {header}
        <ContractEditor
          tenants={tenants}
          owner={{ ownerName: contract.account.ownerName, businessName: contract.account.name }}
          initial={{
            id: contract.id,
            tenantId: contract.tenantId,
            title: contract.title,
            body: contract.body,
            startDate: iso(contract.startDate),
            endDate: iso(contract.endDate),
            monthlyRent: contract.monthlyRent != null ? String(contract.monthlyRent) : "",
            deposit: contract.deposit != null ? String(contract.deposit) : "",
          }}
        />
      </div>
    );
  }

  const steps = [
    { label: "You signed", at: contract.ownerSignedAt, by: contract.ownerSignedName },
    { label: "Sent to tenant", at: contract.sentAt },
    { label: "Tenant opened it", at: contract.viewedAt },
    { label: "Tenant signed", at: contract.tenantSignedAt, by: contract.tenantSignedName },
  ];

  return (
    <div className="space-y-6 max-w-3xl">
      {header}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_auto]">
        <ol className="rounded-xl border border-th-line bg-th-surface p-5 space-y-3">
          {steps.map((s) => (
            <li key={s.label} className="flex items-start gap-3 text-sm">
              {s.at ? <CheckCircle2 className="h-4 w-4 mt-0.5 text-th-paid" /> : <Circle className="h-4 w-4 mt-0.5 text-th-faint" />}
              <div>
                <p className={s.at ? "text-th-ink" : "text-th-faint"}>{s.label}{s.by ? ` — ${s.by}` : ""}</p>
                {s.at && <p className="text-xs text-th-faint">{when(s.at)}</p>}
              </div>
            </li>
          ))}
          {contract.status === "void" && <li className="text-sm text-th-danger">This contract was voided. The signing link no longer works.</li>}
        </ol>
        <div className="flex flex-col gap-2 md:w-56">
          <a href={`/api/contracts/${contract.id}/pdf`} className="inline-flex items-center justify-center gap-2 rounded-lg bg-th-brand px-4 py-2 text-sm font-medium text-th-on-brand hover:bg-th-brand-hover">
            <Download className="h-4 w-4" /> Download PDF
          </a>
          <ContractActions
            id={contract.id}
            status={contract.status}
            signLink={signUrl(contract.signToken)}
            tenantHasEmail={!!contract.tenant.email}
          />
        </div>
      </div>

      <div className="rounded-xl border border-th-line bg-th-surface p-5 space-y-3">
        <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
          {contract.startDate && <p className="text-th-muted">Start: <span className="text-th-ink">{formatDate(contract.startDate)}</span></p>}
          {contract.endDate && <p className="text-th-muted">End: <span className="text-th-ink">{formatDate(contract.endDate)}</span></p>}
          {contract.monthlyRent != null && <p className="text-th-muted">Rent: <span className="text-th-ink">{formatCurrency(contract.monthlyRent)}/mo</span></p>}
          {contract.deposit != null && <p className="text-th-muted">Deposit: <span className="text-th-ink">{formatCurrency(contract.deposit)}</span></p>}
        </div>
        {contract.kind === "pdf" ? (
          <>
            <p className="text-sm text-th-muted">
              {wordContractNotes(contract.body) ? "Converted from Word" : "Uploaded PDF"}, {contract.pageCount} page{contract.pageCount === 1 ? "" : "s"} · signatures on {contract.signEveryPage ? "every page" : "the last page"}
              {contract.tenantPagesSigned ? ` · tenant signed ${contract.tenantPagesSigned} page${contract.tenantPagesSigned === 1 ? "" : "s"} one by one` : ""}
            </p>
            <div className="max-h-[70vh] overflow-y-auto rounded-xl bg-th-raised p-3">
              <PdfPages key={contract.status} url={`/api/contracts/${contract.id}/pdf?inline=1`} pageCount={contract.pageCount ?? undefined} />
            </div>
          </>
        ) : (
          <pre className="max-h-[480px] overflow-y-auto whitespace-pre-wrap rounded-lg bg-black/30 p-4 font-sans text-sm leading-relaxed text-th-ink/80">{contract.body}</pre>
        )}
        {contract.documentHash && (
          <p className="break-all text-[11px] text-th-faint">Document fingerprint (SHA-256): {contract.documentHash}</p>
        )}
      </div>
    </div>
  );
}
