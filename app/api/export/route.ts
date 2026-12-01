import { NextResponse } from "next/server";
import { currentActor } from "@/lib/collections/actor";
import { prisma } from "@/lib/prisma";
import { buildSheet, DATASET_KEYS, isDatasetKey, parsePeriod, periodLabel, type DatasetKey } from "@/lib/export/datasets";
import { sheetToCsv, sheetsToXlsx, sheetsToZip } from "@/lib/export/write";

export const maxDuration = 60;

/**
 * Download account data.
 *   GET /api/export?datasets=all|tenants,ledger,…&period=all|month|year&value=2026-11|2026&format=xlsx|csv
 * Office users only (owner and staff); caretakers and tenants are refused.
 */
export async function GET(req: Request) {
  const actor = await currentActor();
  if (!actor || actor.kind !== "ADMIN") return NextResponse.json({ error: "Only the office can download data" }, { status: 403 });

  const url = new URL(req.url);
  const requested = (url.searchParams.get("datasets") ?? "all").split(",").map((s) => s.trim()).filter(Boolean);
  const keys: DatasetKey[] = requested.includes("all") ? DATASET_KEYS : requested.filter(isDatasetKey);
  if (keys.length === 0) return NextResponse.json({ error: "Choose at least one kind of data" }, { status: 400 });
  let period;
  try {
    period = parsePeriod(url.searchParams.get("period"), url.searchParams.get("value"));
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
  const format = url.searchParams.get("format") === "csv" ? "csv" : "xlsx";

  const account = await prisma.account.findUnique({ where: { id: actor.accountId }, select: { name: true } });
  const sheets = [];
  for (const k of keys) sheets.push(await buildSheet(actor.accountId, k, period));

  const slug = (account?.name ?? "tenanthub").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "tenanthub";
  const base = `${slug}-${keys.length === 1 ? keys[0] : "data"}-${periodLabel(period)}`;
  const headers = (type: string, filename: string) => ({
    "Content-Type": type,
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });

  if (format === "xlsx") {
    const buf = await sheetsToXlsx(sheets, { accountName: account?.name ?? "", period: periodLabel(period) });
    return new NextResponse(new Uint8Array(buf), { headers: headers("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", `${base}.xlsx`) });
  }
  if (sheets.length === 1) {
    return new NextResponse(sheetToCsv(sheets[0]), { headers: headers("text/csv; charset=utf-8", `${base}.csv`) });
  }
  const zip = await sheetsToZip(sheets, `${slug}-${periodLabel(period)}`);
  return new NextResponse(new Uint8Array(zip), { headers: headers("application/zip", `${base}-csv.zip`) });
}
