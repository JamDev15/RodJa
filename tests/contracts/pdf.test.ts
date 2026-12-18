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

// ─── Word contracts ──────────────────────────────────────────────────────────

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const wp = (text: string, pPr = "", rPr = "") => `<w:p><w:pPr>${pPr}</w:pPr><w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
const li = (text: string, ilvl: number, numId = 1) => wp(text, `<w:numPr><w:ilvl w:val="${ilvl}"/><w:numId w:val="${numId}"/></w:numPr>`);

async function docx(body: string, extra: Record<string, string> = {}): Promise<Buffer> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  zip.file("[Content_Types].xml", "<Types/>");
  zip.file("word/document.xml", `<w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>`);
  const lvl = (i: number, fmt: string, text: string) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:pPr><w:ind w:left="${720 * (i + 1)}" w:hanging="720"/></w:pPr></w:lvl>`;
  zip.file("word/numbering.xml", `<w:numbering ${W}><w:abstractNum w:abstractNumId="0">${lvl(0, "decimal", "%1.")}${lvl(1, "decimal", "%1.%2")}${lvl(2, "lowerLetter", "(%3)")}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num></w:numbering>`);
  for (const [k, v] of Object.entries(extra)) zip.file(k, v);
  return zip.generateAsync({ type: "nodebuffer" });
}

function wordText(bytes: Uint8Array): string {
  const f = join(mkdtempSync(join(tmpdir(), "word-")), "a.pdf");
  writeFileSync(f, bytes);
  return execFileSync("pdftotext", ["-layout", f, "-"]).toString();
}

test("Word: text, peso signs, clause numbers and tables all survive, and the result can be signed", { skip: !hasPdftotext }, async () => {
  const { wordToPdf } = await import("../../lib/word-to-pdf");
  const cell = (t: string) => `<w:tc>${wp(t)}</w:tc>`;
  const file = await docx([
    wp("CONTRACT OF LEASE", '<w:jc w:val="center"/>', "<w:b/>"), wp("Señor Peñaflor pays ₱3,500.00 “monthly”"),
    li("Term", 0), li("One year", 1), li("Renewable", 1), li("in writing", 2), li("signed", 2), li("Deposit", 0), li("One month", 1), li("Restarted", 0, 2),
    `<w:tbl><w:tblGrid><w:gridCol w:w="4000"/><w:gridCol w:w="4000"/></w:tblGrid><w:tr>${cell("Advance")}${cell("₱7,000.00")}</w:tr></w:tbl>`,
  ].join(""));
  const { pdf } = await wordToPdf(file);
  const text = wordText(pdf).replace(/[ \t]+/g, " ");
  for (const s of ["CONTRACT OF LEASE", "Señor Peñaflor pays ₱3,500.00 “monthly”", "1. Term", "1.1 One year", "1.2 Renewable", "(a) in writing", "(b) signed", "2. Deposit", "2.1 One month", "1. Restarted", "Advance ₱7,000.00"]) assert.ok(text.includes(s), `missing: ${s}`);
  const { pageCount } = await inspectContractPdf(pdf);
  assert.equal(pageCount, 1);
  const signed = await buildUploadedContractPdf(pdf, input(), { signEveryPage: true, tenantPagesSigned: 1 });
  assert.match(wordText(signed), /Maria Tenant/);
});

test("Word: every letter is really drawn, not only copyable (font trimming once dropped letters)", { skip: !hasPdftotext }, async () => {
  const { wordToPdf } = await import("../../lib/word-to-pdf");
  for (const font of ["Calibri", "Arial", "Times New Roman"]) {
    const ink = async (text: string) => {
      const { pdf } = await wordToPdf(await docx(wp(text, "", `<w:rFonts w:ascii="${font}"/><w:sz w:val="40"/>`)));
      const f = join(mkdtempSync(join(tmpdir(), "ink-")), "a.pdf");
      writeFileSync(f, pdf);
      const pgm = execFileSync("pdftoppm", ["-gray", "-r", "50", f], { maxBuffer: 1e8 });
      return pgm.filter((v, i) => i > 15 && v < 160).length;
    };
    const parts = ["Move", "out", "Agree", "ment"];
    const separately = (await Promise.all(parts.map(ink))).reduce((a, b) => a + b, 0);
    const together = await ink(parts.join(""));
    assert.ok(together > separately * 0.85, `${font}: ${together} of ${separately}`);
    for (const ch of "ABCMPaegost₱ñ159") assert.ok((await ink(ch)) > 5, `${font}: "${ch}" is invisible`);
  }
});

test("Word: refuses what it can't reproduce instead of dropping it", async () => {
  const { wordToPdf } = await import("../../lib/word-to-pdf");
  const no = async (body: string, why: RegExp) => assert.rejects(wordToPdf(await docx(body)), (e: Error) => e instanceof ContractPdfError && why.test(e.message));
  await no(`<w:p><w:ins><w:r><w:t>new</w:t></w:r></w:ins></w:p>`, /tracked changes/);
  await no(`<w:p><w:r><w:t>x</w:t><w:footnoteReference w:id="1"/></w:r></w:p>`, /footnotes/);
  await no(`<w:p><w:r><w:pict><w:txbxContent>${wp("hidden clause")}</w:txbxContent></w:pict></w:r></w:p>`, /text boxes/);
  await no(wp("契約"), /characters/);
  await no("<w:p/>", /empty/);
  await assert.rejects(wordToPdf(Buffer.from("not a zip")), ContractPdfError);
});

test("Word files are recognised by content; macros and other zips are not", async () => {
  const { sniffWordFile, sniffFileType } = await import("../../lib/collections/files");
  const good = await docx(wp("x"));
  assert.equal(sniffWordFile(good)?.ext, "docx");
  assert.equal(sniffFileType(good), null, "payment proofs and IDs still refuse Word");
  assert.equal(sniffWordFile(await docx(wp("x"), { "word/vbaProject.bin": "m" })), null);
  assert.equal(sniffWordFile(Buffer.from("PK\x03\x04 something else")), null);
});
