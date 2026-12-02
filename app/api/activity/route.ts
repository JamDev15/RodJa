import { NextResponse } from "next/server";
import { currentActor } from "@/lib/collections/actor";
import { activitySheet, type ActivityFilter } from "@/lib/activity-view";
import { sheetToCsv, sheetsToXlsx } from "@/lib/export/write";
import { prisma } from "@/lib/prisma";

/** Download the (filtered) activity history: ?format=csv|xlsx&from=&to=&area=&action=&who=&q=&tenantId=. Owner/staff only. */
export async function GET(req: Request) {
  const actor = await currentActor();
  if (!actor || actor.kind !== "ADMIN") return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  const sp = new URL(req.url).searchParams;
  const f: ActivityFilter = {
    from: sp.get("from") ?? undefined, to: sp.get("to") ?? undefined, area: sp.get("area") ?? undefined,
    action: sp.get("action") ?? undefined, who: sp.get("who") ?? undefined, q: sp.get("q") ?? undefined, tenantId: sp.get("tenantId") ?? undefined,
  };
  const sheet = await activitySheet(actor.accountId, f);
  const account = await prisma.account.findUnique({ where: { id: actor.accountId }, select: { name: true } });
  const range = [f.from, f.to].filter(Boolean).join("_to_") || "all-time";
  const name = `activity-history-${range}`;
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (sp.get("format") === "csv") {
    return new NextResponse(sheetToCsv(sheet), { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"` } });
  }
  const xlsx = await sheetsToXlsx([sheet], { accountName: account?.name ?? "", period: range.replace(/_/g, " ") });
  return new NextResponse(new Uint8Array(xlsx), {
    headers: { ...headers, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${name}.xlsx"` },
  });
}
