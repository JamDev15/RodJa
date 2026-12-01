import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument, StandardFonts, degrees } from "pdf-lib";
import {
  buildUploadedContractPdf,
  ContractPdfError,
  inspectContractPdf,
  pagesSignedComplete,
  signedPageNumbers,
} from "../../lib/contract-pdf";
import type { ContractPdfInput } from "../../lib/pdf";

// 1×1 PNG stands in for a drawn signature.
const SIG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

async function samplePdf(rotations: number[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  rotations.forEach((r, i) => {
    const page = doc.addPage([595, 842]);
    page.drawText(`Original clause page ${i + 1}`, { x: 60, y: 760, size: 14, font });
    page.setRotation(degrees(r));
  });
  return doc.save();
}

function input(over: Partial<ContractPdfInput> = {}): ContractPdfInput {
  return {
    id: "ctr_test", title: "Lease for Unit 3", body: "", status: "signed",
    startDate: null, endDate: null, monthlyRent: 5000, deposit: 5000, documentHash: "abc123",
    ownerSignature: SIG, ownerSignedName: "Byron Owner", ownerSignedAt: new Date("2026-12-01T02:00:00Z"), ownerSignedIp: "1.2.3.4",
    tenantSignature: SIG, tenantSignedName: "Maria Tenant", tenantSignedAt: new Date("2026-12-02T02:00:00Z"), tenantSignedIp: "5.6.7.8",
    sentAt: new Date("2026-12-01T02:00:00Z"), viewedAt: null,
    ownerName: "Byron Owner", businessName: "Santos Apartments", ownerEmail: "o@example.com",
    tenantName: "Maria Tenant", tenantEmail: null, tenantPhone: "09170000000",
    propertyName: "Santos Apartments", propertyAddress: "Cebu", unitNumber: "3",
    ...over,
  };
}

// Reading the stamped text back needs poppler's pdftotext; skip those checks without it.
const hasPdftotext = (() => {
  try { execFileSync("pdftotext", ["-v"], { stdio: "ignore" }); return true; } catch { return false; }
})();

function pdfText(bytes: Uint8Array, page?: number): string {
  const dir = mkdtempSync(join(tmpdir(), "ctr-"));
  const f = join(dir, "c.pdf");
  writeFileSync(f, bytes);
  const args = page ? ["-f", String(page), "-l", String(page), f, "-"] : [f, "-"];
  return execFileSync("pdftotext", args).toString();
}

test("which pages carry signatures", () => {
  assert.deepEqual(signedPageNumbers(3, true), [1, 2, 3]);
  assert.deepEqual(signedPageNumbers(3, false), [3]);
  assert.equal(pagesSignedComplete([1, 2, 3], 3, true), true);
  assert.equal(pagesSignedComplete([1, 3], 3, true), false);
  assert.equal(pagesSignedComplete([1, 2, 3, 4], 3, true), false);
  assert.equal(pagesSignedComplete([3], 3, false), true);
  assert.equal(pagesSignedComplete(undefined, 3, false), false);
});

test("upload checks: real PDF passes, junk and empty are refused", async () => {
  assert.deepEqual(await inspectContractPdf(await samplePdf([0, 0])), { pageCount: 2 });
  await assert.rejects(inspectContractPdf(new TextEncoder().encode("%PDF-1.4 not really")), ContractPdfError);
});

test("every page is stamped (rotated pages too) and the audit page is added", { skip: !hasPdftotext && "pdftotext not installed" }, async () => {
  const original = await samplePdf([0, 90, 180, 270]);
  const out = await buildUploadedContractPdf(original, input(), { signEveryPage: true, tenantPagesSigned: 4 });
  const doc = await PDFDocument.load(out);
  assert.equal(doc.getPageCount(), 5);
  for (let p = 1; p <= 4; p++) {
    const t = pdfText(out, p);
    assert.match(t, new RegExp(`Original clause page ${p}`));
    assert.match(t, /Byron Owner/, `owner on page ${p}`);
    assert.match(t, /Maria Tenant/, `tenant on page ${p}`);
    assert.match(t, new RegExp(`Page ${p} of 4`));
  }
  const audit = pdfText(out, 5);
  assert.match(audit, /Signature audit trail/);
  assert.match(audit, /Every page/);
  assert.match(audit, /confirmed 4 pages one by one/);
});

test("last-page-only leaves earlier pages untouched; unsigned tenant shows a blank slot", { skip: !hasPdftotext && "pdftotext not installed" }, async () => {
  const original = await samplePdf([0, 0, 0]);
  const out = await buildUploadedContractPdf(
    original,
    input({ status: "sent", tenantSignature: null, tenantSignedName: null, tenantSignedAt: null }),
    { signEveryPage: false, tenantPagesSigned: null }
  );
  assert.doesNotMatch(pdfText(out, 1), /Byron Owner/);
  const last = pdfText(out, 3);
  assert.match(last, /Byron Owner/);
  assert.match(last, /Sign here/);
  assert.match(pdfText(out, 4), /The last page/);
});
