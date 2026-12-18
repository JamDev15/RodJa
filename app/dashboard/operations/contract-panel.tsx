import Link from "next/link";
import { Card } from "@/components/operations/bits";
import { UploadForm } from "@/components/operations/upload-form";
import { ContractStatusBadge } from "@/app/dashboard/contracts/status-badge";
import { CONTRACT_FILE_ACCEPT, MAX_CONTRACT_FILE_MB } from "@/lib/contract-files";
import { disabledFeatures } from "@/lib/features";
import { prisma } from "@/lib/prisma";
import { formatDate } from "@/lib/utils";

const NEXT_STEP: Record<string, string> = { draft: "Sign and send", sent: "Waiting for the tenant · open", signed: "Open signed copy", void: "Open" };

/** Upload a move-in or move-out contract and follow its signatures. The file becomes a normal contract, signed under Contracts. */
export async function ContractPanel({ stage, accountId, tenantId, unitNumber, canUpload = true }: { stage: "MOVE_IN" | "MOVE_OUT"; accountId: string; tenantId: string; unitNumber: string; canUpload?: boolean }) {
  const [contracts, off] = await Promise.all([
    prisma.contract.findMany({ where: { accountId, tenantId }, orderBy: { createdAt: "desc" }, select: { id: true, title: true, status: true, createdAt: true, tenantSignedAt: true } }),
    disabledFeatures(accountId),
  ]);
  const name = stage === "MOVE_IN" ? "Move-in contract" : "Move-out contract";
  if (off.has("contracts")) {
    return (
      <p className="text-sm text-th-muted">
        Contracts are turned off. <Link href="/dashboard/settings/features" className="font-medium text-th-accent hover:underline">Turn them on in Settings</Link> to upload a contract and have it signed online.
      </p>
    );
  }
  return (
    <Card className="space-y-3">
      <p className="text-sm text-th-muted">Upload a PDF or Word file. You sign it first, then the tenant gets a link to sign on their phone or computer. You both get the signed PDF.</p>
      {contracts.length > 0 && (
        <ul className="divide-y divide-th-line text-sm" aria-label="Contracts for this tenant">
          {contracts.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="min-w-0 text-th-ink">
                {c.title} <span className="text-xs text-th-muted">· {c.tenantSignedAt ? `signed ${formatDate(c.tenantSignedAt)}` : `added ${formatDate(c.createdAt)}`}</span>
              </span>
              <span className="flex items-center gap-3">
                <ContractStatusBadge status={c.status} />
                <Link href={`/dashboard/contracts/${c.id}`} className="font-medium text-th-accent hover:underline">{NEXT_STEP[c.status] ?? "Open"} →</Link>
              </span>
            </li>
          ))}
        </ul>
      )}
      {canUpload && (
        <UploadForm
          url="/api/contracts/upload"
          hidden={{ tenantId }}
          toggleLabel={`Upload ${name.toLowerCase()}`}
          submitLabel="Upload & continue to signing"
          successMessage="Uploaded. Check the pages, then sign and send it."
          redirectTo="/dashboard/contracts/:id"
          fileLabel="Contract (PDF or Word)"
          fileHint={`PDF or Word (.docx), up to ${MAX_CONTRACT_FILE_MB} MB. Word files are turned into a PDF for signing.`}
          accept={CONTRACT_FILE_ACCEPT}
          maxMb={MAX_CONTRACT_FILE_MB}
          fields={[
            { name: "title", label: "Title", required: true, defaultValue: `${name} – Room ${unitNumber}` },
            { name: "signEveryPage", label: "Where do signatures go?", type: "select", options: [{ value: "true", label: "Every page" }, { value: "false", label: "Last page only" }] },
          ]}
        />
      )}
    </Card>
  );
}
