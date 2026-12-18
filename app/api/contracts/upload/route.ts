import { NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { currentActor } from "@/lib/collections/actor";
import { BillingError } from "@/lib/collections/errors";
import { DOCX_MIME, readUpload, storeFile } from "@/lib/collections/files";
import { ContractPdfError, inspectContractPdf, MAX_CONTRACT_PDF_BYTES } from "@/lib/contract-pdf";
import { newSignToken } from "@/lib/contracts";
import { WORD_CONTRACT_PREFIX } from "@/lib/contract-files";
import { contractCreateSchema, formatZodError } from "@/lib/validations";
import { wordToPdf } from "@/lib/word-to-pdf";

const pdfContractSchema = contractCreateSchema.omit({ body: true });

/** Creates a draft contract from an uploaded PDF or Word file (multipart form). Word files are converted to PDF, and that PDF is what gets signed. Owner/staff only. */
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
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Please choose a PDF or Word file." }, { status: 400 });
  if (file.size > MAX_CONTRACT_PDF_BYTES) return NextResponse.json({ error: "The file is larger than 4 MB. Compress it (or remove scanned photos) and try again." }, { status: 413 });

  try {
    let upload = await readUpload(file, { word: true });
    const original = upload.name;
    let notes: string[] | null = null;
    if (upload.kind.mime === DOCX_MIME) {
      const converted = await wordToPdf(upload.bytes);
      const bytes = Buffer.from(converted.pdf);
      notes = converted.notes;
      upload = { bytes, kind: { mime: "application/pdf", ext: "pdf" }, sha256: crypto.createHash("sha256").update(bytes).digest("hex"), name: original.replace(/\.docx$/i, "") + ".pdf" };
    } else if (upload.kind.ext === "doc") {
      return NextResponse.json({ error: "This is the older Word format (.doc). In Word, use File › Save As and choose .docx or PDF, then upload that." }, { status: 400 });
    } else if (upload.kind.mime !== "application/pdf") {
      return NextResponse.json({ error: "Please upload the contract as a PDF or Word (.docx) file." }, { status: 400 });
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
        body: notes
          ? [`${WORD_CONTRACT_PREFIX}${original} (${pageCount} page${pageCount === 1 ? "" : "s"})`, ...notes].join("\n")
          : `Uploaded PDF: ${stored.fileName} (${pageCount} page${pageCount === 1 ? "" : "s"})`,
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
