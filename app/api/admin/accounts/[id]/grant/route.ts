import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { grantAccess } from "@/lib/admin-access";

/** Platform admin only: mark an account paid for some months (payment received outside the app). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session || (session.user as { role?: string } | undefined)?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as { months?: unknown; amount?: unknown; note?: unknown } | null;
  if (!body) return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  const r = await grantAccess(id, {
    months: Number(body.months),
    amount: Number(body.amount),
    note: typeof body.note === "string" ? body.note : null,
  });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.error === "Account not found" ? 404 : 400 });
  return NextResponse.json(r);
}
