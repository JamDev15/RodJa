import ExcelJS from "exceljs";
import JSZip from "jszip";
import type { Column, Row, Sheet } from "./datasets";

/** Text that a spreadsheet would run as a formula is prefixed with ' (CSV injection). */
function safeText(v: string): string {
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

function csvCell(c: Column, v: Row[string]): string {
  if (v == null || v === "") return "";
  if (c.kind === "pesos") return Number(v).toFixed(2);
  if (c.kind === "number") return String(v);
  if (c.kind === "bool") return v ? "Yes" : "No";
  const s = safeText(String(v));
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV with a UTF-8 BOM so Excel shows ₱ and ñ correctly. */
export function sheetToCsv(sheet: Sheet): string {
  const lines = [sheet.columns.map((c) => csvCell({ ...c, kind: "text" }, c.label)).join(",")];
  for (const r of sheet.rows) lines.push(sheet.columns.map((c) => csvCell(c, r[c.key])).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n";
}

/** One Excel workbook, one tab per dataset, with peso and date formats and a totals row. */
export async function sheetsToXlsx(sheets: Sheet[], meta: { accountName: string; period: string }): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "TenantHub";
  wb.created = new Date();
  const used = new Set<string>();
  for (const s of sheets) {
    // Excel tab names: max 31 chars, no : \ / ? * [ ], unique.
    let name = s.title.replace(/[:\\/?*[\]]/g, " ").slice(0, 31);
    for (let i = 2; used.has(name); i++) name = `${s.title.slice(0, 28)} ${i}`;
    used.add(name);
    const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = s.columns.map((c) => ({
      header: c.label,
      key: c.key,
      width: c.width ?? (c.kind === "pesos" ? 14 : c.kind === "date" ? 12 : 14),
      style: c.kind === "pesos" ? { numFmt: '#,##0.00' } : {},
    }));
    ws.getRow(1).font = { bold: true };
    ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF9" } };
    for (const r of s.rows) {
      const out: Record<string, unknown> = {};
      for (const c of s.columns) {
        const v = r[c.key];
        if (v == null || v === "") out[c.key] = null;
        else if (c.kind === "pesos" || c.kind === "number") out[c.key] = Number(v);
        else if (c.kind === "bool") out[c.key] = v ? "Yes" : "No";
        else if (c.kind === "date") out[c.key] = String(v);
        else out[c.key] = safeText(String(v));
      }
      ws.addRow(out);
    }
    const pesoCols = s.columns.filter((c) => c.kind === "pesos");
    if (s.rows.length > 0 && pesoCols.length > 0) {
      const totals: Record<string, unknown> = { [s.columns[0].key]: "Total" };
      for (const c of pesoCols) totals[c.key] = Math.round(s.rows.reduce((sum, r) => sum + (Number(r[c.key]) || 0), 0) * 100) / 100;
      const row = ws.addRow(totals);
      row.font = { bold: true };
    }
    if (s.rows.length === 0) ws.addRow({ [s.columns[0].key]: "No records for this period" });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: s.columns.length } };
  }
  const about = wb.addWorksheet("About");
  about.addRows([["TenantHub export"], ["Account", meta.accountName], ["Period", meta.period], ["Created", new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC"], ["Amounts", "Philippine pesos"]]);
  about.getColumn(1).width = 14;
  about.getColumn(2).width = 40;
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Several CSV files in one ZIP. */
export async function sheetsToZip(sheets: Sheet[], prefix: string): Promise<Buffer> {
  const zip = new JSZip();
  for (const s of sheets) zip.file(`${prefix}-${s.key}.csv`, sheetToCsv(s));
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
