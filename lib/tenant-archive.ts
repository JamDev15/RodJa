// Statements kept after a tenant is deleted permanently. Erasing a tenant
// removes all their records, so a final PDF statement and an Excel file with
// all their records are saved first, under the account. Office only.

import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { requireAdmin, type Actor } from "@/lib/collections/actor";
import { conflict, notFound } from "@/lib/collections/errors";
import { deleteStoredFile, storeFile } from "@/lib/collections/files";
import { safeName, statementPdf, statementXlsx, tenantStatement } from "@/lib/export/tenant-statement";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const manila = (d: Date) => new Date(d.getTime() + 8 * 3600_000).toISOString().slice(0, 10);

/** Saves the final statement. Throws if it can't, so the caller doesn't erase anything. Returns the file ids. */
export async function saveFinalStatement(tenantId: string): Promise<string[]> {
  const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { unit: { select: { propertyId: true, property: { select: { accountId: true } } } } } });
  if (!t) throw notFound("Tenant not found");
  const accountId = t.unit.property.accountId;
  const s = (await tenantStatement(accountId, tenantId))!;
  const out = s.tenant.moveOutDate ?? s.tenant.deletedAt;
  const base = `${safeName(s.tenant.name)} - ${safeName(s.tenant.unit.property.name)} Unit ${safeName(s.tenant.unit.unitNumber)} - ${manila(s.tenant.moveInDate)} to ${out ? manila(out) : "present"}`;
  const ids: string[] = [];
  try {
    for (const [bytes, mime, ext] of [[await statementPdf(s), "application/pdf", "pdf"], [await statementXlsx(s), XLSX, "xlsx"]] as const) {
      const name = `${base}.${ext}`;
      const file = new File([new Uint8Array(bytes)], name, { type: mime });
      const stored = await storeFile(
        // No tenant on the file: it outlives them, and no tenant may open it.
        { actor: { kind: "ADMIN", id: "system", role: "LANDLORD", accountId }, accountId, propertyId: t.unit.propertyId, tenantId: null, purpose: "TENANT_ARCHIVE", file },
        { bytes, kind: { mime, ext }, sha256: crypto.createHash("sha256").update(bytes).digest("hex"), name },
      );
      ids.push(stored.id);
    }
    return ids;
  } catch (err) {
    console.error("[archive] final statement not saved", tenantId, err);
    await Promise.all(ids.map((id) => deleteStoredFile(id).catch(() => undefined)));
    throw conflict(`${s.tenant.name} wasn't deleted, because a copy of their statement couldn't be saved. Please try again.`);
  }
}

export interface SavedStatement { name: string; savedAt: Date; pdfId: string | null; xlsxId: string | null }

/** Statements saved from permanently deleted tenants, newest first. */
export async function savedStatements(accountId: string): Promise<SavedStatement[]> {
  const files = await prisma.storedFile.findMany({ where: { accountId, purpose: "TENANT_ARCHIVE" }, select: { id: true, fileName: true, createdAt: true }, orderBy: { createdAt: "asc" } });
  const out: SavedStatement[] = [];
  for (const f of files) {
    const name = f.fileName.replace(/\.(pdf|xlsx)$/, "");
    const key = f.fileName.endsWith(".pdf") ? "pdfId" : "xlsxId";
    // Each save is a PDF followed by its Excel file.
    const open = out.find((s) => s.name === name && s[key] === null);
    if (open) open[key] = f.id;
    else out.push({ name, savedAt: f.createdAt, pdfId: null, xlsxId: null, [key]: f.id });
  }
  return out.reverse();
}

/** Owner: remove a saved statement for good. */
export async function deleteSavedStatement(actor: Actor | null, fileIds: string[]) {
  requireAdmin(actor);
  if (actor.role !== "LANDLORD") throw conflict("Only the owner can delete saved statements");
  const files = await prisma.storedFile.findMany({ where: { id: { in: fileIds }, accountId: actor.accountId, purpose: "TENANT_ARCHIVE" }, select: { id: true } });
  if (files.length === 0) throw notFound("Saved statement not found");
  for (const f of files) await deleteStoredFile(f.id);
  return { deleted: files.length };
}
