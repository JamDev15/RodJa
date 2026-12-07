import { NextResponse } from "next/server";
import { currentActor } from "@/lib/collections/actor";
import { isMonth } from "@/lib/analytics";
import { buildMonthlyReport, collectMonthlyReport, emailMonthlyReport, reportCsv } from "@/lib/monthly-report";

export const maxDuration = 60;

/**
 * The monthly landlord report. Office users only (owner and staff).
 *   GET  ?month=2026-11&format=xlsx                     → the Excel workbook
 *   GET  ?month=2026-11&format=csv&part=bills|unpaid|payments|tenants|expenses|maintenance
 *   POST { month }                                      → emails it to the owner's login email now
 */
export async function GET(req: Request) {
  const actor = await currentActor();
  if (!actor || actor.kind !== "ADMIN") return NextResponse.json({ error: "Only the office can download reports" }, { status: 403 });
  const url = new URL(req.url);
  const month = url.searchParams.get("month") ?? "";
  if (!isMonth(month)) return NextResponse.json({ error: "Choose a month" }, { status: 400 });

  if (url.searchParams.get("format") === "csv") {
    const c = reportCsv(await collectMonthlyReport(actor.accountId, month), url.searchParams.get("part") ?? "bills");
    if (!c) return NextResponse.json({ error: "Unknown report part" }, { status: 400 });
    return new NextResponse(c.csv, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${month}-${c.filename}"`, "Cache-Control": "no-store" },
    });
  }
  const { xlsx } = await buildMonthlyReport(actor.accountId, month);
  return new NextResponse(new Uint8Array(xlsx), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="TenantHub-Report-${month}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}

export async function POST(req: Request) {
  const actor = await currentActor();
  if (!actor || actor.kind !== "ADMIN") return NextResponse.json({ error: "Only the office can send reports" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { month?: unknown };
  const month = typeof body.month === "string" ? body.month : "";
  if (!isMonth(month)) return NextResponse.json({ error: "Choose a month" }, { status: 400 });
  try {
    const ok = await emailMonthlyReport(actor.accountId, month);
    if (!ok) return NextResponse.json({ error: "The email couldn't be sent. Please try again." }, { status: 502 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Monthly report email failed:", err);
    return NextResponse.json({ error: "Something went wrong building the report. Please try again." }, { status: 500 });
  }
}
