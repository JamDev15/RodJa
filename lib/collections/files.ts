// Private storage for billing evidence (payment proofs, VECO receipts).
//
// Files are never exposed by a public URL. With Supabase configured they go
// to a PRIVATE bucket and are fetched server-side with the service key; with
// no Supabase (local development, tests) the bytes are kept in Postgres.
// Either way the only way to read one is /api/files/[id], which checks who
// is asking first (canReadFile).

import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import type { Actor } from "./actor";
import { invalid } from "./errors";
import { shrinkPhoto, SMALL_ENOUGH_BYTES } from "@/lib/image-shrink";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BUCKET = process.env.COLLECTIONS_BUCKET ?? "collections-private";

type Kind = { mime: string; ext: string };

/** Identify the file by its content, not by the browser-supplied type or name. */
export function sniffFileType(bytes: Uint8Array): Kind | null {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a)
    return { mime: "image/png", ext: "png" };
  if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return { mime: "image/webp", ext: "webp" };
  if (b.length >= 5 && String.fromCharCode(...b.slice(0, 5)) === "%PDF-") return { mime: "application/pdf", ext: "pdf" };
  return null;
}

export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Word files, by content: .docx (a zip holding word/document.xml) or the older .doc. Files with macros are refused. */
export function sniffWordFile(bytes: Uint8Array): Kind | null {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (b.length > 4 && b.readUInt32BE(0) === 0x504b0304 && b.includes("word/document.xml")) return b.includes("vbaProject.bin") ? null : { mime: DOCX_MIME, ext: "docx" };
  if (b.length > 8 && b.readUInt32BE(0) === 0xd0cf11e0 && b.includes(Buffer.from("WordDocument", "utf16le"))) return { mime: "application/msword", ext: "doc" };
  return null;
}

export type FilePurpose =
  | "PAYMENT_PROOF"
  | "VECO_RECEIPT"
  | "PROPERTY_LOGO"
  | "OCCUPANT_ID"
  | "OCCUPANT_PHOTO"
  | "LEASE_DOCUMENT"
  | "MOVEOUT_PHOTO"
  | "MAINTENANCE_PHOTO"
  | "MESSAGE_ATTACHMENT"
  | "CHECKLIST_PHOTO"
  | "EXPENSE_RECEIPT"
  | "UTILITY_BILL"
  | "CONTRACT_DOCUMENT"
  | "CHANNEL_PHOTO"
  | "CHANNEL_ATTACHMENT"
  | "PAYMENT_QR"
  | "METER_PHOTO"
  | "TENANT_ARCHIVE";

/** Purposes a tenant may read when the file belongs to their tenancy. IDs, inspection and checklist photos are office-only. */
const TENANT_READABLE = new Set(["PAYMENT_PROOF", "VECO_RECEIPT", "LEASE_DOCUMENT", "MAINTENANCE_PHOTO", "MESSAGE_ATTACHMENT"]);

/** Stored exactly as uploaded: QR codes must stay sharp enough to scan, and logos are printed on PDFs. */
const KEEP_AS_UPLOADED: FilePurpose[] = ["PAYMENT_QR", "PROPERTY_LOGO"];

export interface StoreFileInput {
  actor: Actor;
  accountId: string;
  propertyId: string | null;
  tenantId: string | null;
  purpose: FilePurpose;
  file: File;
}

export async function readUpload(file: File | null | undefined, opts: { word?: boolean } = {}): Promise<{ bytes: Buffer; kind: Kind; sha256: string; name: string }> {
  if (!file || typeof file === "string" || file.size === 0) throw invalid("Please attach a file");
  if (file.size > MAX_UPLOAD_BYTES) throw invalid("File is too large (max 5 MB)");
  const bytes = Buffer.from(await file.arrayBuffer());
  const kind = sniffFileType(bytes) ?? (opts.word ? sniffWordFile(bytes) : null);
  if (!kind) throw invalid(`Unsupported file type — upload a JPG, PNG, WEBP${opts.word ? ", PDF or Word file (no macros)" : " or PDF"}`);
  const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
  const name = (file.name || `upload.${kind.ext}`).replace(/[^\w.\- ]+/g, "_").slice(0, 120);
  return { bytes, kind, sha256, name };
}

async function putObject(path: string, bytes: Uint8Array, mime: string) {
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": mime, "x-upsert": "false" },
    body: new Uint8Array(bytes),
  });
  if (!res.ok) {
    console.error("Private upload failed:", res.status, await res.text().catch(() => ""));
    throw new Error("Could not store the file. Please try again.");
  }
}

const asJpgName = (name: string) => `${name.replace(/\.\w{1,5}$/, "")}.jpg`;

/**
 * Stores an upload. Photos are made smaller first (lib/image-shrink.ts).
 * sha256 stays the hash of what was uploaded, so sending the same receipt
 * twice is still caught.
 */
export async function storeFile(input: StoreFileInput, upload?: Awaited<ReturnType<typeof readUpload>>) {
  const original = upload ?? (await readUpload(input.file));
  const small = KEEP_AS_UPLOADED.includes(input.purpose) ? null : await shrinkPhoto(original.bytes, original.kind);
  const u = small ? { ...original, ...small, name: asJpgName(original.name) } : original;
  const id = crypto.randomUUID();
  let storage: "SUPABASE_PRIVATE" | "DATABASE" = "DATABASE";
  let objectPath: string | null = null;

  if (SUPABASE_URL && SUPABASE_KEY) {
    objectPath = `${input.accountId}/${input.purpose.toLowerCase()}/${id}.${u.kind.ext}`;
    await putObject(objectPath, u.bytes, u.kind.mime);
    storage = "SUPABASE_PRIVATE";
  }

  return prisma.storedFile.create({
    data: {
      id,
      accountId: input.accountId,
      propertyId: input.propertyId,
      tenantId: input.tenantId,
      purpose: input.purpose,
      fileName: u.name,
      mimeType: u.kind.mime,
      sizeBytes: u.bytes.length,
      sha256: u.sha256,
      storage,
      objectPath,
      data: storage === "DATABASE" ? new Uint8Array(u.bytes) : null,
      uploadedBy: input.actor.id,
      uploadedByRole: input.actor.role,
    },
    select: { id: true, sha256: true, mimeType: true, sizeBytes: true, fileName: true },
  });
}

/**
 * Admins of the owning account read everything in it. A tenant reads files
 * of their own tenancy whose purpose is tenant-readable (never ID documents
 * or inspection photos), plus their account's property logo. Caretakers
 * read nothing here; see canReadFileAsync for maintenance photos.
 */
export function canReadFile(actor: Actor | null, file: { accountId: string; tenantId: string | null; purpose?: string }): boolean {
  if (!actor) return false;
  if (actor.kind === "ADMIN") return file.accountId === actor.accountId;
  if (actor.kind === "TENANT") {
    if (file.accountId !== actor.accountId) return false;
    if (file.purpose === "PROPERTY_LOGO" || file.purpose === "PAYMENT_QR") return true; // shown to every tenant of the account
    if (file.purpose && !TENANT_READABLE.has(file.purpose)) return false;
    return file.tenantId === actor.tenantId;
  }
  return false;
}

/** canReadFile, plus caretakers: maintenance and meter photos of properties assigned to them. */
export async function canReadFileAsync(actor: Actor | null, file: { id?: string; accountId: string; tenantId: string | null; purpose?: string; propertyId?: string | null }): Promise<boolean> {
  if (canReadFile(actor, file)) return true;
  // Channel photos and attachments: tenants who are members of that channel.
  if (actor?.kind === "TENANT" && file.accountId === actor.accountId && (file.purpose === "CHANNEL_PHOTO" || file.purpose === "CHANNEL_ATTACHMENT") && "id" in file && typeof file.id === "string") {
    const { tenantCanReadChannelFile } = await import("@/lib/channels");
    return tenantCanReadChannelFile(actor.tenantId, actor.accountId, file.id, file.purpose);
  }
  if (actor?.kind !== "CARETAKER" || file.accountId !== actor.accountId) return false;
  if ((file.purpose !== "MAINTENANCE_PHOTO" && file.purpose !== "METER_PHOTO") || !file.propertyId) return false;
  const assigned = await prisma.caretakerProperty.findFirst({ where: { userId: actor.id, propertyId: file.propertyId }, select: { id: true } });
  return !!assigned;
}

/** Removes a stored file and its bytes. */
export async function deleteStoredFile(id: string): Promise<void> {
  const file = await prisma.storedFile.findUnique({ where: { id }, select: { storage: true, objectPath: true } });
  if (!file) return;
  if (file.storage === "SUPABASE_PRIVATE" && file.objectPath && SUPABASE_URL && SUPABASE_KEY) {
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${file.objectPath}`, { method: "DELETE", headers: { Authorization: `Bearer ${SUPABASE_KEY}` } });
    if (!res.ok && res.status !== 404 && res.status !== 400) throw new Error("Could not delete the file. Please try again.");
  }
  await prisma.storedFile.delete({ where: { id } });
}

export async function readFileBytes(file: { storage: string; objectPath: string | null; data: Uint8Array | null }): Promise<Uint8Array | null> {
  if (file.storage === "DATABASE") return file.data ? new Uint8Array(file.data) : null;
  if (!SUPABASE_URL || !SUPABASE_KEY || !file.objectPath) return null;
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${file.objectPath}`, {
    headers: { Authorization: `Bearer ${SUPABASE_KEY}` },
    cache: "no-store",
  });
  if (!res.ok) return null;
  return new Uint8Array(await res.arrayBuffer());
}

/** Photos stored before uploads were made smaller. Anything uploaded later has already been through shrinkPhoto. */
const SHRINK_UPLOADED_BEFORE = new Date("2027-01-31T00:00:00Z");

/**
 * Daily job: replaces a few old, large photos with smaller copies. The
 * full-size original stays in the bucket; only the record points to the copy.
 */
export async function shrinkOldPhotos(limit = 5): Promise<{ shrunk: number; failed: number }> {
  if (!SUPABASE_URL || !SUPABASE_KEY) return { shrunk: 0, failed: 0 };
  const files = await prisma.storedFile.findMany({
    where: {
      storage: "SUPABASE_PRIVATE",
      mimeType: { startsWith: "image/" },
      sizeBytes: { gt: SMALL_ENOUGH_BYTES * 5 },
      purpose: { notIn: KEEP_AS_UPLOADED },
      createdAt: { lt: SHRINK_UPLOADED_BEFORE },
      objectPath: { not: null },
    },
    orderBy: { sizeBytes: "desc" },
    take: limit,
    select: { id: true, storage: true, objectPath: true, data: true, mimeType: true, fileName: true },
  });
  let shrunk = 0;
  let failed = 0;
  for (const f of files) {
    try {
      const bytes = await readFileBytes(f);
      const small = bytes && (await shrinkPhoto(bytes, { mime: f.mimeType, ext: "" }));
      if (!small) {
        failed++;
        continue;
      }
      const objectPath = `${f.objectPath!.replace(/\.\w+$/, "")}-${crypto.randomUUID().slice(0, 8)}.jpg`;
      await putObject(objectPath, small.bytes, small.kind.mime);
      await prisma.storedFile.update({
        where: { id: f.id },
        data: { objectPath, sizeBytes: small.bytes.length, mimeType: small.kind.mime, fileName: asJpgName(f.fileName) },
      });
      shrunk++;
    } catch (err) {
      failed++;
      console.error(`Could not shrink stored photo ${f.id}:`, err);
    }
  }
  return { shrunk, failed };
}
