import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { currentActor } from "@/lib/collections/actor";
import { BillingError } from "@/lib/collections/errors";
import { readUpload, storeFile } from "@/lib/collections/files";
import { ContractPdfError, inspectContractPdf, MAX_CONTRACT_PDF_BYTES } from "@/lib/contract-pdf";
import { newSignToken } from "@/lib/contracts";
import { contractCreateSchema, formatZodError } from "@/lib/validations";

const pdfContractSchema = contractCreateSchema.omit({ body: true });

/** Creates a draft contract from an uploaded PDF (multipart form). Owner/staff only. */
export async function POST(req: Request) {
  const actor = await currentActor();
  if (!actor || actor.kind !== "ADMIN") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let form: FormData;
  try { form = await req.formData(); } catch { return NextResponse.json({ error: "The upload didn't come through. Please try again." }, { status: 400 }); }

  const str = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
  };
  const parsed = pdfContractSchema.safeParse({
    tenantId: str("tenantId") ?? "",
    title: str("title") ?? "",
    startDate: str("startDate"),
    endDate: str("endDate"),
    monthlyRent: str("monthlyRent"),
    deposit: str("deposit"),
  });
  if (!parsed.success) return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });

  const tenant = await prisma.tenant.findFirst({
    where: { id: parsed.data.tenantId, unit: { property: { accountId: actor.accountId } } },
    select: { id: true, unit: { select: { propertyId: true } } },
  });
  if (!tenant) return NextResponse.json({ error: "Tenant not found" }, { status: 404 });

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Please choose a PDF file." }, { status: 400 });
  if (file.size > MAX_CONTRACT_PDF_BYTES) return NextResponse.json({ error: "The PDF is larger than 4 MB. Compress it (or remove scanned photos) and try again." }, { status: 413 });

  try {
    const upload = await readUpload(file);
    if (upload.kind.mime !== "application/pdf") {
      return NextResponse.json({ error: "Only PDF files for now. For a Word file, use File › Save As › PDF first." }, { status: 400 });
    }
    const { pageCount } = await inspectContractPdf(upload.bytes);
    const stored = await storeFile(
      { actor, accountId: actor.accountId, propertyId: tenant.unit.propertyId, tenantId: tenant.id, purpose: "CONTRACT_DOCUMENT", file },
      upload
    );
    const contract = await prisma.contract.create({
      data: {
        ...parsed.data,
        accountId: actor.accountId,
        status: "draft",
        signToken: newSignToken(),
        kind: "pdf",
        body: `Uploaded PDF: ${stored.fileName} (${pageCount} page${pageCount === 1 ? "" : "s"})`,
        sourceFileId: stored.id,
        sourceSha256: stored.sha256,
        pageCount,
        signEveryPage: form.get("signEveryPage") !== "false",
      },
    });
    return NextResponse.json({ id: contract.id }, { status: 201 });
  } catch (err) {
    if (err instanceof ContractPdfError || err instanceof BillingError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
