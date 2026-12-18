// One tenant's statement of account, to download or keep as a backup:
//   - PDF: who they are, every month's bills, what was paid and what's owed;
//   - Excel: the same, plus a tab for everything else kept about them;
//   - ZIP: both, with the signed contracts and every file on record.
// Never includes the portal PIN, signing links or other secrets.

import JSZip from "jszip";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { chargeKind } from "@/lib/money-received";
import { contractInclude, contractPdf, pdfFilename } from "@/lib/contracts";
import { readFileBytes } from "@/lib/collections/files";
import { netOf, outstandingOf } from "@/lib/collections/statement-math";
import { CONTENT_W, INK, LINE, MARGIN, MUTED, PAGE_W, pdfDate, Writer } from "@/lib/pdf";
import { getMonthLabel } from "@/lib/utils";
import { buildSheet, TENANT_DATASETS, type Sheet } from "./datasets";
import { sheetsToXlsx } from "./write";

/** Enough for years of photos; anything past it is listed in the README instead of failing. */
const MAX_BACKUP_BYTES = 150 * 1024 * 1024;
const r2 = (n: number) => Math.round(n * 100) / 100;
const day = (d: Date) => new Date(d.getTime() + 8 * 3600_000).toISOString().slice(0, 10);

export interface StatementRow { month: string; source: "Bill tracker" | "Statement"; rent: number; electric: number; water: number; other: number; billed: number; paid: number; balance: number }
export interface StatementPayment { date: string; description: string; method: string; status: string; amount: number }

export async function tenantStatement(accountId: string, tenantId: string) {
  const tenant = await prisma.tenant.findFirst({
    where: { id: tenantId, unit: { property: { accountId } } },
    include: { unit: { include: { property: { include: { account: true } } } }, leaseTerms: { orderBy: { startDate: "desc" }, take: 1 } },
  });
  if (!tenant) return null;
  const [ledgers, charges, payments, rentPayments, deposits] = await Promise.all([
    prisma.monthlyLedger.findMany({ where: { tenantId }, orderBy: { month: "asc" } }),
    prisma.charge.findMany({ where: { tenantId, status: "POSTED" }, include: { adjustments: { where: { reversedAt: null } }, allocations: { where: { reversedAt: null } } } }),
    prisma.payment.findMany({ where: { tenantId }, orderBy: { createdAt: "asc" } }),
    prisma.rentPayment.findMany({ where: { tenantId }, orderBy: { paidOn: "asc" }, include: { allocations: { where: { reversedAt: null } } } }),
    prisma.depositTransaction.findMany({ where: { tenantId } }),
  ]);

  const rows: StatementRow[] = [];
  for (const l of ledgers) {
    const bill = (billed: number | null, paid: number | null, isPaid: boolean) => ({ billed: billed ?? 0, left: !billed ? 0 : paid != null ? Math.max(0, billed - paid) : isPaid ? 0 : billed });
    const rent = bill(l.rentAmount, l.rentPaidAmount, l.rentPaid);
    const electric = bill(l.electricAmount, l.electricPaidAmount, l.electricPaid);
    const water = bill(l.waterAmount, l.waterPaidAmount, l.waterPaid);
    const other = bill(l.otherAmount, l.otherPaidAmount, l.otherPaid);
    const carry = { billed: Math.max(0, l.balance), left: l.balancePaid ? 0 : Math.max(0, l.balance) };
    const all = [rent, electric, water, other, carry];
    const billed = r2(all.reduce((s, x) => s + x.billed, 0));
    if (billed === 0) continue;
    const balance = r2(all.reduce((s, x) => s + x.left, 0));
    rows.push({ month: l.month, source: "Bill tracker", rent: rent.billed, electric: electric.billed, water: water.billed, other: r2(other.billed + carry.billed), billed, paid: r2(billed - balance), balance });
  }
  const byMonth = new Map<string, StatementRow>();
  for (const c of charges) {
    const line = { type: c.type, grossCentavos: c.amountCentavos, adjustmentsCentavos: c.adjustments.reduce((s, a) => s + a.amountCentavos, 0), allocatedCentavos: c.allocations.reduce((s, a) => s + a.amountCentavos, 0) };
    const row = byMonth.get(c.billingMonth) ?? { month: c.billingMonth, source: "Statement", rent: 0, electric: 0, water: 0, other: 0, billed: 0, paid: 0, balance: 0 };
    const net = netOf(line) / 100;
    const left = outstandingOf(line) / 100;
    const kind = chargeKind(c.type);
    row[kind] = r2(row[kind] + net);
    row.billed = r2(row.billed + net);
    row.balance = r2(row.balance + left);
    row.paid = r2(row.billed - row.balance);
    byMonth.set(c.billingMonth, row);
  }
  rows.push(...byMonth.values());
  rows.sort((a, b) => a.month.localeCompare(b.month) || a.source.localeCompare(b.source));

  const method: Record<string, string> = { gcash: "GCash", maya: "Maya", bank: "Bank", cash: "Cash", deposit: "From deposit", other: "Other" };
  const status: Record<string, string> = { approved: "Approved", submitted: "Waiting", waived: "Waived", APPROVED: "Approved", PENDING: "Waiting", REJECTED: "Rejected", REVERSED: "Reversed" };
  const paid: StatementPayment[] = [
    // Unpaid reminder placeholders aren't payments.
    ...payments.filter((p) => p.rejectedReason || !["pending", "late"].includes(p.status)).map((p) => ({
      date: day(p.paidDate ?? p.createdAt), description: `For ${getMonthLabel(p.month)}`, method: method[p.method ?? ""] ?? p.method ?? "", status: ["pending", "late"].includes(p.status) ? "Rejected" : status[p.status] ?? p.status, amount: p.amount,
    })),
    ...rentPayments.map((p) => ({ date: p.paidOn.toISOString().slice(0, 10), description: p.receiptNumber ? `Receipt ${p.receiptNumber}` : "Payment", method: method[p.method] ?? p.method, status: status[p.status] ?? p.status, amount: p.amountCentavos / 100 })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  const total = (k: "billed" | "paid" | "balance") => r2(rows.reduce((s, x) => s + x[k], 0));
  const credit = r2(rentPayments.filter((p) => p.status === "APPROVED").reduce((s, p) => s + Math.max(0, p.amountCentavos - p.allocations.reduce((x, a) => x + a.amountCentavos, 0)), 0) / 100);
  const held = (fund: string) => deposits.filter((d) => d.fund === fund).reduce((s, d) => s + d.amountCentavos, 0) / 100;
  return {
    tenant, account: tenant.unit.property.account, rows, payments: paid,
    totals: { billed: total("billed"), paid: total("paid"), balance: total("balance"), credit, owed: r2(total("balance") - credit) },
    depositHeld: held("SECURITY_DEPOSIT"), advanceHeld: held("ADVANCE_RENT"),
  };
}
export type TenantStatement = NonNullable<Awaited<ReturnType<typeof tenantStatement>>>;

const amount = (n: number) => new Intl.NumberFormat("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

export async function statementPdf(s: TenantStatement, now = new Date()): Promise<Buffer> {
  const { tenant: t, account } = s;
  const doc = await PDFDocument.create();
  doc.setTitle(`Statement of account - ${t.name}`);
  doc.setAuthor(account.name);
  doc.setCreator("TenantHub (tenant-hub.app)");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const w = new Writer(doc, font, bold, `${account.name} · Statement of account · ${t.name}`);

  w.text(account.name, { size: 10, color: MUTED, gap: 0 });
  w.text("Statement of account", { size: 20, bold: true, gap: 2 });
  w.text(`As of ${pdfDate(now, true)}`, { size: 9.5, color: MUTED, gap: 8 });
  const lease = t.leaseTerms[0];
  w.kv([
    ["Tenant", t.name],
    ["Room", `${t.unit.property.name}, Unit ${t.unit.unitNumber}`],
    ["Contact", [t.phone, t.email].filter(Boolean).join(" · ")],
    ["Moved in", pdfDate(t.moveInDate, false, true)],
    ...(t.moveOutDate ? [["Moved out", pdfDate(t.moveOutDate, false, true)] as [string, string]] : []),
    ...(lease ? [["Lease", `${pdfDate(lease.startDate)} to ${lease.endDate ? pdfDate(lease.endDate) : "open-ended"}`] as [string, string]] : []),
    ["Monthly rent", `PHP ${amount(t.unit.rentAmount)}, due on day ${t.dueDay} of each month`],
    ["Deposit held", s.depositHeld || s.advanceHeld ? `Security deposit PHP ${amount(s.depositHeld)} · Advance rent PHP ${amount(s.advanceHeld)}` : t.depositAmount ? `PHP ${amount(t.depositAmount)} (${t.depositPaid ? "marked paid" : "not marked paid"})` : "None recorded"],
  ]);
  w.y -= 8;

  type Col = { label: string; width: number; right?: boolean };
  const table = (cols: Col[], body: string[][], total?: string[]) => {
    const size = 8.5;
    const rowOf = (cells: string[], f: typeof font, color = INK) => {
      let x = MARGIN;
      cells.forEach((c, i) => {
        let text = w.safe(c);
        const room = cols[i].width - 8;
        if (f.widthOfTextAtSize(text, size) > room) { while (text.length > 1 && f.widthOfTextAtSize(`${text}...`, size) > room) text = text.slice(0, -1); text += "..."; }
        w.page.drawText(text, { x: cols[i].right ? x + cols[i].width - 4 - f.widthOfTextAtSize(text, size) : x + 4, y: w.y - 12, size, font: f, color });
        x += cols[i].width;
      });
      w.y -= 18;
    };
    const head = () => {
      w.page.drawRectangle({ x: MARGIN, y: w.y - 18, width: CONTENT_W, height: 18, color: rgb(0.95, 0.96, 0.98) });
      rowOf(cols.map((c) => c.label), bold, MUTED);
    };
    w.ensure(54);
    head();
    for (const r of body) {
      const before = w.pageNo;
      w.ensure(18);
      if (w.pageNo !== before) head();
      rowOf(r, font);
      w.page.drawLine({ start: { x: MARGIN, y: w.y }, end: { x: PAGE_W - MARGIN, y: w.y }, thickness: 0.4, color: LINE });
    }
    if (total) { w.ensure(18); rowOf(total, bold); }
    w.y -= 12;
  };

  w.text("Monthly bills", { size: 12, bold: true, gap: 6 });
  if (s.rows.length === 0) w.text("No bills recorded.", { size: 10, color: MUTED, gap: 12 });
  else {
    const money = (label: string, width = 57) => ({ label, width, right: true });
    const sum = (k: "rent" | "electric" | "water" | "other") => amount(s.rows.reduce((n, r) => n + r[k], 0));
    table(
      [{ label: "Month", width: CONTENT_W - 57 * 7 }, money("Rent"), money("Electric"), money("Water"), money("Other"), money("Billed"), money("Paid"), money("Balance")],
      s.rows.map((r) => [getMonthLabel(r.month), amount(r.rent), amount(r.electric), amount(r.water), amount(r.other), amount(r.billed), amount(r.paid), amount(r.balance)]),
      ["Total", sum("rent"), sum("electric"), sum("water"), sum("other"), amount(s.totals.billed), amount(s.totals.paid), amount(s.totals.balance)],
    );
    w.text(`${s.totals.owed < 0 ? "Credit" : "Balance due"}: PHP ${amount(Math.abs(s.totals.owed))}`, { size: 13, bold: true, gap: 2 });
    if (s.totals.credit > 0) w.text(`After PHP ${amount(s.totals.credit)} in payments not yet applied to a bill.`, { size: 9, color: MUTED, gap: 2 });
    w.text("Amounts in Philippine pesos. \"Other\" includes other charges and previous balances carried into a month.", { size: 8.5, color: MUTED, gap: 14 });
  }

  w.text("Payments", { size: 12, bold: true, gap: 6 });
  if (s.payments.length === 0) w.text("No payments recorded one by one. Bills the office marked as paid count under \"Paid\" above.", { size: 10, color: MUTED });
  else {
    table(
      [{ label: "Date", width: 70 }, { label: "Details", width: CONTENT_W - 310 }, { label: "Method", width: 80 }, { label: "Status", width: 80 }, { label: "Amount", width: 80, right: true }],
      s.payments.map((p) => [p.date, p.description, p.method, p.status, amount(p.amount)]),
      ["Approved", "", "", "", amount(s.payments.filter((p) => p.status === "Approved").reduce((n, p) => n + p.amount, 0))],
    );
    w.text("Bills the office marked as paid without recording a payment count under \"Paid\" above but aren't listed here.", { size: 8.5, color: MUTED });
  }
  return Buffer.from(await doc.save());
}

/** The statement as the first Excel tab, then everything else kept about the tenant (empty ones left out). */
export async function statementXlsx(s: TenantStatement): Promise<Buffer> {
  const pesos = (key: string, label: string) => ({ key, label: `${label} (₱)`, kind: "pesos" as const });
  const first: Sheet = {
    key: "ledger", title: "Statement of account",
    columns: [{ key: "month", label: "Month", kind: "text", width: 16 }, pesos("rent", "Rent"), pesos("electric", "Electric"), pesos("water", "Water"), pesos("other", "Other"), pesos("billed", "Billed"), pesos("paid", "Paid"), pesos("balance", "Balance"), { key: "source", label: "From", kind: "text", width: 14 }],
    rows: s.rows.map((r) => ({ ...r, month: getMonthLabel(r.month) })),
  };
  const sheets = [first];
  for (const key of TENANT_DATASETS) {
    const sheet = await buildSheet(s.account.id, key, { kind: "all" }, s.tenant.id);
    if (sheet.rows.length) sheets.push(sheet);
  }
  return sheetsToXlsx(sheets, { accountName: `${s.account.name} · ${s.tenant.name}`, period: "All records" });
}

const FOLDER: Record<string, string> = {
  PAYMENT_PROOF: "Payment proofs", VECO_RECEIPT: "Electric receipts", OCCUPANT_ID: "IDs and photos", OCCUPANT_PHOTO: "IDs and photos", LEASE_DOCUMENT: "Lease files",
  MOVEOUT_PHOTO: "Move-out photos", MAINTENANCE_PHOTO: "Repairs", MESSAGE_ATTACHMENT: "Messages", CHECKLIST_PHOTO: "Checklist files", METER_PHOTO: "Meter photos", CHANNEL_ATTACHMENT: "Messages",
};
export const safeName = (v: string) => v.normalize("NFC").replace(/[^\p{L}\p{N} ._-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "file";

/** PDF + Excel + signed contracts + every stored file, streamed as it's built. */
export async function statementBackup(s: TenantStatement): Promise<{ stream: ReadableStream<Uint8Array>; missing: string[] }> {
  const zip = new JSZip();
  const name = safeName(s.tenant.name);
  zip.file(`${name} - Statement of account.pdf`, await statementPdf(s));
  zip.file(`${name} - All records.xlsx`, await statementXlsx(s));
  const missing: string[] = [];
  let size = 0;
  const add = (path: string, bytes: Uint8Array) => {
    if (size + bytes.length > MAX_BACKUP_BYTES) { missing.push(`${path} (backup size limit reached)`); return; }
    size += bytes.length;
    zip.file(path, bytes);
  };

  const contracts = await prisma.contract.findMany({ where: { accountId: s.account.id, tenantId: s.tenant.id, status: { not: "draft" } }, include: contractInclude, orderBy: { createdAt: "asc" } });
  for (const [i, c] of contracts.entries()) {
    const path = `Contracts/${i + 1} - ${safeName(pdfFilename(c))}`;
    try { add(path, await contractPdf(c)); } catch (err) { console.error("[backup] contract", c.id, err); missing.push(path); }
  }
  const files = await prisma.storedFile.findMany({ where: { accountId: s.account.id, tenantId: s.tenant.id, purpose: { not: "CONTRACT_DOCUMENT" } }, select: { id: true, purpose: true, fileName: true, createdAt: true }, orderBy: { createdAt: "asc" } });
  for (const [i, f] of files.entries()) {
    const path = `${FOLDER[f.purpose] ?? "Other files"}/${day(f.createdAt)} ${String(i + 1).padStart(3, "0")} ${safeName(f.fileName)}`;
    try {
      const row = await prisma.storedFile.findUniqueOrThrow({ where: { id: f.id }, select: { storage: true, objectPath: true, data: true } });
      const bytes = await readFileBytes(row);
      if (bytes) add(path, bytes); else missing.push(path);
    } catch (err) { console.error("[backup] file", f.id, err); missing.push(path); }
  }
  // Proofs uploaded before private storage: their links are public addresses.
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const old = await prisma.payment.findMany({ where: { tenantId: s.tenant.id, proofUrl: { startsWith: "http" } }, select: { id: true, month: true, proofUrl: true } });
  for (const [i, p] of old.entries()) {
    const path = `Payment proofs/${p.month} earlier proof ${i + 1}${/\.\w{3,4}(?=$|\?)/.exec(p.proofUrl!)?.[0] ?? ""}`;
    try {
      const res = base && new URL(p.proofUrl!).origin === new URL(base).origin ? await fetch(p.proofUrl!, { signal: AbortSignal.timeout(8000) }) : null;
      if (res?.ok) add(path, new Uint8Array(await res.arrayBuffer())); else missing.push(path);
    } catch { missing.push(path); }
  }
  zip.file("README.txt", [
    `Backup of ${s.tenant.name}, ${s.tenant.unit.property.name} Unit ${s.tenant.unit.unitNumber}`,
    `Created ${pdfDate(new Date(), true)} by TenantHub for ${s.account.name}.`,
    "", "This file contains personal information (contact details, and IDs if uploaded). Keep it private.",
    ...(missing.length ? ["", "These files could not be included. Open them in TenantHub instead:", ...missing.map((m) => `- ${m}`)] : []),
  ].join("\r\n"));
  const node = zip.generateNodeStream({ type: "nodebuffer", streamFiles: true, compression: "STORE" });
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      node.on("data", (c: Buffer) => { controller.enqueue(new Uint8Array(c)); if ((controller.desiredSize ?? 1) <= 0) node.pause(); });
      node.on("end", () => controller.close());
      node.on("error", (e) => controller.error(e));
    },
    pull() { node.resume(); },
  });
  return { stream, missing };
}
