import { NextResponse } from "next/server";
import { currentActor } from "@/lib/collections/actor";
import { prisma } from "@/lib/prisma";
import { analyticsSheets, entriesBetween, firstMonth, isKind, isMonth, KIND_LABEL, monthsBetween, totalsByMonth } from "@/lib/analytics";
import { manilaMonth } from "@/lib/money-received";
import { sheetToCsv, sheetsToXlsx } from "@/lib/export/write";

export const maxDuration = 60;

/**
 * Download money received.
 *   GET /api/analytics/export?kind=all|rent|electric|water|other&from=2026-07&to=2026-12|from=all&format=xlsx|csv&view=months|payments
 * Excel has both tabs (by month, payments); CSV is one of them (`view`, default months).
 * Office users only (owner and staff).
 */
export async function GET(req: Request) {
  const actor = await currentActor();
  if (!actor || actor.kind !== "ADMIN") return NextResponse.json({ error: "Only the office can download data" }, { status: 403 });

  const url = new URL(req.url);
  const kindParam = url.searchParams.get("kind") ?? "all";
  const kind = isKind(kindParam) ? kindParam : null;
  if (!kind && kindParam !== "all") return NextResponse.json({ error: "Unknown bill type" }, { status: 400 });

  const now = manilaMonth(new Date());
  const fromParam = url.searchParams.get("from");
  const from = fromParam === "all" || !fromParam ? await firstMonth(actor.accountId) : fromParam;
  const to = url.searchParams.get("to") ?? now;
  if (!isMonth(from) || !isMonth(to) || from > to) return NextResponse.json({ error: "Choose a valid month range" }, { status: 400 });

  const entries = await entriesBetween(actor.accountId, from, to);
  const months = totalsByMonth(entries, monthsBetween(from, to));
  const sheets = analyticsSheets(entries, months, kind);

  const account = await prisma.account.findUnique({ where: { id: actor.accountId }, select: { name: true } });
  const slug = (account?.name ?? "tenanthub").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "tenanthub";
  const base = `${slug}-${kind ?? "all-bills"}-${from}-to-${to}`;
  const headers = (type: string, filename: string) => ({
    "Content-Type": type,
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });

  if (url.searchParams.get("format") === "csv") {
    const payments = url.searchParams.get("view") === "payments";
    return new NextResponse(sheetToCsv(sheets[payments ? 1 : 0]), { headers: headers("text/csv; charset=utf-8", `${base}-${payments ? "payments" : "by-month"}.csv`) });
  }
  const buf = await sheetsToXlsx(sheets, { accountName: account?.name ?? "", period: `${kind ? KIND_LABEL[kind] : "All bills"}, ${from} to ${to}` });
  return new NextResponse(new Uint8Array(buf), { headers: headers("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", `${base}.xlsx`) });
}
