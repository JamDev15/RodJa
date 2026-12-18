// Data export: account scoping, period filters, Excel/CSV output.
//   TEST_DATABASE_URL=postgresql://... node --import tsx --test tests/export/export.test.ts
import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import JSZip from "jszip";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test("export tests skipped (set TEST_DATABASE_URL)", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = url;
  run();
}

function run() {
  let prisma: typeof import("@/lib/prisma").prisma;
  let ds: typeof import("@/lib/export/datasets");
  let w: typeof import("@/lib/export/write");
  const tag = `x${Date.now().toString(36)}`;
  let accountA: string, accountB: string;

  before(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    ds = await import("@/lib/export/datasets");
    w = await import("@/lib/export/write");
    const plan = await prisma.plan.create({ data: { name: `P ${tag}`, price: 0, maxUnits: 9, maxTenants: 9, maxProperties: 9, features: [] } });
    for (const who of ["A", "B"]) {
      const acc = await prisma.account.create({ data: { name: `Acct ${who} ${tag}`, ownerName: who, email: `${who}.${tag}@example.test`, password: "x", planId: plan.id } });
      const prop = await prisma.property.create({ data: { accountId: acc.id, name: `${who} Apartments`, address: "Cebu", type: "apartment" } });
      const unit = await prisma.unit.create({ data: { propertyId: prop.id, unitNumber: "1", rentAmount: 5000, status: "occupied" } });
      const t = await prisma.tenant.create({ data: { unitId: unit.id, name: who === "A" ? "=HYPERLINK(\"x\")" : `Tenant ${who}`, phone: `0917${tag}${who}`.slice(0, 20), moveInDate: new Date("2026-01-10T00:00:00+08:00"), portalPin: "secret-hash" } });
      await prisma.monthlyLedger.createMany({
        data: [
          { tenantId: t.id, month: "2026-10", rentAmount: 5000, rentPaid: true, electricAmount: 400, electricPaid: false },
          { tenantId: t.id, month: "2026-11", rentAmount: 5000, rentPaid: false, rentPaidAmount: 2000, electricAmount: 582.78 },
          { tenantId: t.id, month: "2025-12", rentAmount: 4800, rentPaid: true },
        ],
      });
      await prisma.expense.create({ data: { accountId: acc.id, propertyId: prop.id, category: "REPAIRS", description: "Faucet", amountCentavos: 75050, incurredOn: new Date("2026-11-20T00:00:00+08:00"), status: "PAID", source: "MANUAL", createdBy: acc.id } });
      if (who === "A") accountA = acc.id;
      else accountB = acc.id;
    }
  });
  after(async () => prisma?.$disconnect());

  test("periods: month and year bounds in Manila time", () => {
    const m = ds.periodBounds({ kind: "month", month: "2026-12" })!;
    assert.equal(m.from.toISOString(), "2026-11-30T16:00:00.000Z");
    assert.equal(m.to.toISOString(), "2026-12-31T16:00:00.000Z");
    const y = ds.periodBounds({ kind: "year", year: "2026" })!;
    assert.deepEqual([y.fromMonth, y.toMonth], ["2026-01", "2026-12"]);
    assert.throws(() => ds.parsePeriod("month", "2026-13"));
  });

  test("only the account's own data, filtered by month / year / all", async () => {
    const nov = await ds.buildSheet(accountA, "ledger", { kind: "month", month: "2026-11" });
    assert.equal(nov.rows.length, 1);
    assert.equal(nov.rows[0].outstanding, 3582.78, "rent 3,000 left + electric 582.78");
    const y2026 = await ds.buildSheet(accountA, "ledger", { kind: "year", year: "2026" });
    assert.equal(y2026.rows.length, 2);
    const all = await ds.buildSheet(accountA, "ledger", { kind: "all" });
    assert.equal(all.rows.length, 3);
    assert.ok(all.rows.every((r) => !String(r.tenant).includes("Tenant B")), "never another account's tenants");
    const exp = await ds.buildSheet(accountA, "expenses", { kind: "month", month: "2026-11" });
    assert.equal(exp.rows.length, 1);
    assert.equal(exp.rows[0].amount, 750.5);
    const tenants = await ds.buildSheet(accountB, "tenants", { kind: "all" });
    assert.equal(tenants.rows.length, 1);
    assert.ok(!JSON.stringify(tenants.rows).includes("secret-hash"), "PINs never exported");
  });

  test("every dataset builds without error, even with no rows", async () => {
    for (const k of ds.DATASET_KEYS) await ds.buildSheet(accountA, k, { kind: "year", year: "2026" });
  });

  test("Excel: one tab per dataset, pesos as numbers, totals, formula text neutralised", async () => {
    const sheets = [await ds.buildSheet(accountA, "ledger", { kind: "all" }), await ds.buildSheet(accountA, "expenses", { kind: "all" })];
    const buf = await w.sheetsToXlsx(sheets, { accountName: "A", period: "all-time" });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    assert.deepEqual(wb.worksheets.map((s) => s.name), ["Monthly bill tracker", "Expenses", "About"]);
    const ws = wb.getWorksheet("Monthly bill tracker")!;
    const header = (ws.getRow(1).values as unknown[]).slice(1);
    const tenantCol = header.indexOf("Tenant") + 1;
    assert.equal(ws.getRow(2).getCell(tenantCol).value, "'=HYPERLINK(\"x\")");
    const electricCol = header.indexOf("Electric (₱)") + 1;
    const monthCol = header.indexOf("Month") + 1;
    let novRow = 0;
    ws.eachRow((r, n) => { if (r.getCell(monthCol).value === "2026-11") novRow = n; });
    assert.equal(ws.getRow(novRow).getCell(electricCol).value, 582.78, "pesos stored as numbers");
    assert.equal(ws.getRow(ws.rowCount).getCell(1).value, "Total");
  });

  test("tenant statement: only that tenant, right totals, every record, files in the backup", async () => {
    const st = await import("@/lib/export/tenant-statement");
    const { default: JSZip } = await import("jszip");
    const { default: ExcelJS } = await import("exceljs");
    const t = await prisma.tenant.findFirstOrThrow({ where: { unit: { property: { accountId: accountA } } } });
    const other = await prisma.tenant.create({ data: { unitId: t.unitId, name: "Someone else", phone: `x${tag}`, moveInDate: new Date("2026-01-01"), portalPin: "x" } });
    await prisma.monthlyLedger.create({ data: { tenantId: other.id, month: "2026-11", rentAmount: 99999 } });
    const unit = await prisma.unit.findUniqueOrThrow({ where: { id: t.unitId } });
    const reading = { accountId: accountA, propertyId: unit.propertyId, unitId: t.unitId, meterId: "E1", enteredBy: "x", enteredByRole: "LANDLORD" };
    await prisma.electricReading.create({ data: { ...reading, readingDate: new Date("2025-12-31"), value: 90, usage: 5 } }); // before they moved in
    const r = await prisma.electricReading.create({ data: { ...reading, readingDate: new Date("2026-11-30"), value: 140, usage: 40 } });
    await prisma.electricCharge.create({ data: { accountId: accountA, propertyId: unit.propertyId, unitId: t.unitId, tenantId: t.id, readingId: r.id, usage: 40, rate: 14.5694, amountCentavos: 58278, status: "APPROVED" } });
    await prisma.tenancyChecklist.create({ data: { accountId: accountA, tenantId: t.id, kind: "MOVE_IN", title: "Move-in", createdBy: "x", items: { create: [{ position: 0, label: "Keys handed over", done: true, doneAt: new Date("2026-01-10T03:00:00Z"), note: "2 keys" }] } } });
    const file = (tenantId: string, fileName: string) => ({ accountId: accountA, tenantId, purpose: "PAYMENT_PROOF", fileName, mimeType: "image/png", sizeBytes: 4, sha256: "x", storage: "DATABASE", data: new Uint8Array(Buffer.from("PROOF")), uploadedBy: "x", uploadedByRole: "TENANT" });
    await prisma.storedFile.createMany({ data: [file(t.id, "gcash.png"), file(other.id, "not-mine.png"), { ...file(t.id, "lost.png"), data: null }] });

    assert.equal(await st.tenantStatement(accountB, t.id), null, "another account can't read it");
    const s = (await st.tenantStatement(accountA, t.id))!;
    assert.deepEqual(s.rows.map((x) => [x.month, x.billed, x.paid, x.balance]), [["2025-12", 4800, 4800, 0], ["2026-10", 5400, 5000, 400], ["2026-11", 5582.78, 2000, 3582.78]]);
    assert.deepEqual([s.totals.billed, s.totals.paid, s.totals.balance], [15782.78, 11800, 3982.78]);
    assert.equal((await st.statementPdf(s)).subarray(0, 5).toString(), "%PDF-");

    const zip = await JSZip.loadAsync(await new Response((await st.statementBackup(s)).stream).arrayBuffer());
    const names = Object.keys(zip.files);
    assert.ok(names.some((n) => /^Payment proofs\/.*gcash\.png$/.test(n)));
    assert.ok(!names.some((n) => n.includes("not-mine")), "no other tenant's files");
    assert.match(await zip.file("README.txt")!.async("string"), /could not be included[^]*lost\.png/);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await zip.file(names.find((n) => n.endsWith(".xlsx"))!)!.async("arraybuffer")) as never);
    const text = JSON.stringify(wb.worksheets.map((ws) => [ws.name, ws.getSheetValues()]));
    for (const want of ["Statement of account", "Keys handed over", "2 keys", "582.78", "Room meter readings"]) assert.ok(text.includes(want), want);
    for (const never of ["99999", "Someone else", "secret-hash"]) assert.ok(!text.includes(never), never);
    assert.equal((await ds.buildSheet(accountA, "readings", { kind: "all" }, t.id)).rows.length, 1, "not the reading from before they moved in");
    await assert.rejects(ds.buildSheet(accountA, "expenses", { kind: "all" }, t.id), /per tenant/);
  });

  test("CSV: BOM, escaped, and a ZIP for several datasets", async () => {
    const s = await ds.buildSheet(accountA, "ledger", { kind: "month", month: "2026-11" });
    const csv = w.sheetToCsv(s);
    assert.ok(csv.startsWith("﻿"));
    assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
    assert.match(csv, /582\.78/);
    const zip = await JSZip.loadAsync(await w.sheetsToZip([s, await ds.buildSheet(accountA, "expenses", { kind: "all" })], "a"));
    assert.deepEqual(Object.keys(zip.files).sort(), ["a-expenses.csv", "a-ledger.csv"]);
  });
}
