// Uploaded-PDF contracts: checking an upload, and stamping both parties'
// signatures onto the original pages.
//
// The original file is never changed. The signed copy is rebuilt from the
// original plus the stored signatures whenever it's downloaded or emailed,
// so it always matches what was signed.

import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { embedSignature, MUTED, Writer, writeContractAuditTrail, type ContractPdfInput } from "@/lib/pdf";

export const MAX_CONTRACT_PDF_BYTES = 4 * 1024 * 1024; // Vercel caps request bodies at 4.5 MB
export const MAX_CONTRACT_PAGES = 60;

export class ContractPdfError extends Error {}

/** Opens an uploaded PDF and returns its page count, or explains why it can't be used. */
export async function inspectContractPdf(bytes: Uint8Array): Promise<{ pageCount: number }> {
  let pageCount: number;
  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    pageCount = doc.getPageCount();
    doc.getPages(); // throws on a broken page tree
  } catch (err) {
    if (/encrypt/i.test(String((err as Error)?.message))) {
      throw new ContractPdfError("This PDF is password-protected. Save a copy without a password and upload that.");
    }
    throw new ContractPdfError("This file couldn't be opened as a PDF. Try exporting it to PDF again.");
  }
  if (pageCount === 0) throw new ContractPdfError("This PDF has no pages.");
  if (pageCount > MAX_CONTRACT_PAGES) throw new ContractPdfError(`This PDF has ${pageCount} pages. The limit is ${MAX_CONTRACT_PAGES}.`);
  return { pageCount };
}

/** Page numbers (1-based) that carry signatures. */
export function signedPageNumbers(pageCount: number, signEveryPage: boolean): number[] {
  if (pageCount < 1) return [];
  return signEveryPage ? Array.from({ length: pageCount }, (_, i) => i + 1) : [pageCount];
}

/** True when the tenant confirmed exactly the pages that need a signature. */
export function pagesSignedComplete(pagesSigned: number[] | undefined, pageCount: number, signEveryPage: boolean): boolean {
  const need = signedPageNumbers(pageCount, signEveryPage);
  const got = new Set(pagesSigned ?? []);
  return need.every((p) => got.has(p)) && got.size === need.length;
}

/**
 * Draws in "what you see" coordinates: (0,0) is the bottom-left corner of the
 * page as displayed, whatever its /Rotate and crop box.
 */
function viewport(page: PDFPage) {
  const box = page.getCropBox();
  const r = ((page.getRotation().angle % 360) + 360) % 360;
  const swap = r === 90 || r === 270;
  const width = swap ? box.height : box.width;
  const height = swap ? box.width : box.height;
  const at = (vx: number, vy: number) => {
    if (r === 90) return { x: box.x + box.width - vy, y: box.y + vx };
    if (r === 180) return { x: box.x + box.width - vx, y: box.y + box.height - vy };
    if (r === 270) return { x: box.x + vy, y: box.y + box.height - vx };
    return { x: box.x + vx, y: box.y + vy };
  };
  return { width, height, at, rotate: degrees(r) };
}

// Standard fonts only cover WinAnsi; keep the middle dot, swap anything else.
const ascii = (t: string) => t.replace(/[^\x20-\x7E\u00B7]/g, "?");

function stampPage(
  page: PDFPage,
  font: PDFFont,
  bold: PDFFont,
  pageNo: number,
  pageCount: number,
  c: ContractPdfInput,
  owner: PDFImage | null,
  tenant: PDFImage | null
) {
  const v = viewport(page);
  const scale = Math.min(1, v.width / 595); // keep the band in proportion on small pages
  const bandH = 52 * scale;
  const pad = 14 * scale;
  const colW = Math.min(190 * scale, (v.width - pad * 3) / 2);

  const rect = (vx: number, vy: number, w: number, h: number) => {
    const p = v.at(vx, vy);
    page.drawRectangle({ x: p.x, y: p.y, width: w, height: h, rotate: v.rotate, color: rgb(1, 1, 1), opacity: 0.88, borderColor: rgb(0.85, 0.87, 0.9), borderWidth: 0.5 });
  };
  const text = (s: string, vx: number, vy: number, size: number, f = font, color = MUTED) => {
    const p = v.at(vx, vy);
    page.drawText(ascii(s), { x: p.x, y: p.y, size: size * scale, font: f, color, rotate: v.rotate });
  };
  const fit = (s: string, size: number, f: PDFFont, w: number) => {
    let out = ascii(s);
    if (f.widthOfTextAtSize(out, size * scale) <= w) return out;
    while (out.length > 1 && f.widthOfTextAtSize(`${out}...`, size * scale) > w) out = out.slice(0, -1);
    return `${out}...`;
  };

  const slot = (vx: number, label: string, img: PDFImage | null, name: string | null, at: Date | null) => {
    rect(vx, pad * 0.6, colW, bandH);
    const imgBoxH = 26 * scale;
    const imgBoxW = colW - 8 * scale;
    if (img) {
      const s = Math.min(imgBoxW / img.width, imgBoxH / img.height);
      const p = v.at(vx + 4 * scale, pad * 0.6 + 20 * scale);
      page.drawImage(img, { x: p.x, y: p.y, width: img.width * s, height: img.height * s, rotate: v.rotate });
    } else {
      text("Sign here", vx + 6 * scale, pad * 0.6 + 30 * scale, 8);
    }
    const line = v.at(vx + 4 * scale, pad * 0.6 + 18 * scale);
    const lineEnd = v.at(vx + colW - 4 * scale, pad * 0.6 + 18 * scale);
    page.drawLine({ start: line, end: lineEnd, thickness: 0.5, color: MUTED });
    text(fit(name ?? label, 7.5, bold, colW - 8 * scale), vx + 4 * scale, pad * 0.6 + 10 * scale, 7.5, bold, rgb(0.07, 0.09, 0.15));
    const when = at ? at.toLocaleDateString("en-PH", { timeZone: "Asia/Manila", year: "numeric", month: "short", day: "numeric" }) : "";
    text(fit(`${label}${when ? ` · ${when}` : ""}`, 6.5, font, colW - 8 * scale), vx + 4 * scale, pad * 0.6 + 3 * scale, 6.5);
  };

  slot(pad, "Lessor (Owner)", owner, c.ownerSignedAt ? c.ownerSignedName : null, c.ownerSignedAt);
  slot(v.width - pad - colW, "Lessee (Tenant)", tenant, c.tenantSignedAt ? c.tenantSignedName : null, c.tenantSignedAt);
  const mid = `Page ${pageNo} of ${pageCount} · ${c.id}`;
  const midW = font.widthOfTextAtSize(mid, 6 * scale);
  if (v.width - 2 * (pad + colW) > midW + 8) text(mid, (v.width - midW) / 2, pad * 0.6 + 4 * scale, 6);
}

/**
 * The uploaded PDF with signatures in a band at the bottom of every signed
 * page, followed by the signature audit trail page.
 */
export async function buildUploadedContractPdf(
  original: Uint8Array,
  c: ContractPdfInput,
  opts: { signEveryPage: boolean; tenantPagesSigned: number | null }
): Promise<Buffer> {
  const doc = await PDFDocument.load(original, { updateMetadata: false });
  doc.setTitle(c.title);
  doc.setAuthor(c.businessName);
  doc.setProducer("TenantHub");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const owner = await embedSignature(doc, c.ownerSignature);
  const tenant = await embedSignature(doc, c.tenantSignature);

  const pages = doc.getPages();
  const signed = new Set(signedPageNumbers(pages.length, opts.signEveryPage));
  pages.forEach((page, i) => {
    if (signed.has(i + 1)) stampPage(page, font, bold, i + 1, pages.length, c, owner, tenant);
  });

  const w = new Writer(doc, font, bold, `${c.title} · Contract ID ${c.id}`, pages.length + 1);
  writeContractAuditTrail(w, c, { pageCount: pages.length, signEveryPage: opts.signEveryPage, tenantPagesSigned: opts.tenantPagesSigned });
  return Buffer.from(await doc.save());
}
