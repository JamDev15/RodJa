import { NextResponse } from "next/server";
import { currentActor } from "@/lib/collections/actor";
import { safeName, statementBackup, statementPdf, statementXlsx, tenantStatement } from "@/lib/export/tenant-statement";

export const maxDuration = 60;

/**
 * One tenant's statement of account and records. Office users only.
 *   GET /api/tenants/[id]/statement?format=pdf|xlsx|zip
 */
export async function GET(req: Request, ctx: RouteContext<"/api/tenants/[id]/statement">) {
  const { id } = await ctx.params;
  const actor = await currentActor();
  if (!actor || actor.kind !== "ADMIN") return NextResponse.json({ error: "Only the office can download this" }, { status: 403 });
  const s = await tenantStatement(actor.accountId, id);
  if (!s) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const format = new URL(req.url).searchParams.get("format") ?? "pdf";
  const headers = (type: string, name: string) => ({
    "Content-Type": type,
    // Plain name for old browsers, full name (ñ etc.) for the rest.
    "Content-Disposition": `attachment; filename="${name.replace(/[^\x20-\x7E]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  const base = `${safeName(s.tenant.name)} - ${new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)}`;
  if (format === "xlsx") return new NextResponse(new Uint8Array(await statementXlsx(s)), { headers: headers("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", `${base} - Statement of account.xlsx`) });
  if (format === "zip") return new NextResponse((await statementBackup(s)).stream, { headers: headers("application/zip", `${base} - Full backup.zip`) });
  return new NextResponse(new Uint8Array(await statementPdf(s)), { headers: headers("application/pdf", `${base} - Statement of account.pdf`) });
}
