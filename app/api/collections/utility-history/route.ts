import { NextResponse } from "next/server";
import { currentActor } from "@/lib/collections/actor";
import { BillingError } from "@/lib/collections/errors";
import { utilityHistory } from "@/lib/collections/utility-history";
import { sheetToCsv, sheetsToXlsx } from "@/lib/export/write";

export const maxDuration = 60;

export async function GET(req: Request) {
  const actor = await currentActor();
  if (!actor || actor.kind !== "ADMIN") return NextResponse.json({ error: "Only the office can download history" }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const utility = searchParams.get("utility");
  const format = searchParams.get("format");
  const propertyId = searchParams.get("propertyId");
  if (!propertyId || (utility !== "electric" && utility !== "water") || (format !== "csv" && format !== "xlsx")) {
    return NextResponse.json({ error: "Choose a property, a utility, and a download format" }, { status: 400 });
  }

  try {
    const { property, sheet } = await utilityHistory(actor, propertyId, utility);
    const slug = property.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "property";
    const workbook = format === "xlsx" ? await sheetsToXlsx([sheet], { accountName: property.name, period: "All months" }) : null;
    return new NextResponse(workbook ? new Uint8Array(workbook) : sheetToCsv(sheet), {
      headers: {
        "Content-Type": workbook ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${slug}-${utility}-history.${format}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    if (err instanceof BillingError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("Utility history download failed:", err);
    return NextResponse.json({ error: "Could not download utility history" }, { status: 500 });
  }
}
