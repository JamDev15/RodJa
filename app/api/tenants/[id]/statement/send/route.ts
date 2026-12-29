import { NextResponse } from "next/server";
import { currentActor } from "@/lib/collections/actor";
import { safeName, statementPdf, tenantStatement } from "@/lib/export/tenant-statement";
import { sendTenantStatementEmail } from "@/lib/email";

export const maxDuration = 60;

/**
 * Email a tenant their statement of account (PDF attached). Office users only.
 *   POST /api/tenants/[id]/statement/send   { note?: string }
 * Only the PDF goes out: the Excel and the full backup hold office records
 * (IDs, proofs, notes) that stay with the owner.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/tenants/[id]/statement/send">) {
  const { id } = await ctx.params;
  const actor = await currentActor();
  if (!actor || actor.kind !== "ADMIN") return NextResponse.json({ error: "Only the office can send this" }, { status: 403 });

  const body = (await req.json().catch(() => ({}))) as { note?: unknown };
  const note = typeof body.note === "string" ? body.note.slice(0, 1000) : null;

  const s = await tenantStatement(actor.accountId, id);
  if (!s) return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
  const to = s.tenant.email?.trim();
  if (!to) return NextResponse.json({ error: `${s.tenant.name} has no email address. Add one on their tenant page first.` }, { status: 400 });

  const pdf = await statementPdf(s);
  const date = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
  const ok = await sendTenantStatementEmail({
    to,
    tenantName: s.tenant.name,
    ownerName: s.account.ownerName || s.account.name,
    propertyName: s.tenant.unit.property.name,
    owed: s.totals.owed,
    note,
    pdf,
    filename: `${safeName(s.tenant.name)} - Statement of account - ${date}.pdf`,
    replyTo: s.account.email,
    log: { accountId: actor.accountId, tenantId: s.tenant.id, recipientType: "tenant", recipientName: s.tenant.name, category: "report" },
  });
  if (!ok) return NextResponse.json({ error: "The email couldn't be sent. Please try again." }, { status: 502 });
  return NextResponse.json({ sent: true, to });
}
