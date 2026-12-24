import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { customPlanState, endCustomPlan, saveCustomPlan, type CustomPlanResult } from "@/lib/custom-plan";
import { adminCustomPlanSchema, formatZodError } from "@/lib/validations";

type Ctx = { params: Promise<{ id: string }> };

/** Platform admin only: one landlord's own price, tenant limit and one-time setup fee. */
async function notAdmin() {
  const session = await auth();
  return (session?.user as { role?: string } | undefined)?.role === "SUPER_ADMIN" ? null : NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}
const reply = (r: CustomPlanResult) => (r.ok ? NextResponse.json(r) : NextResponse.json({ error: r.error }, { status: r.error === "Account not found" ? 404 : 400 }));

export async function GET(_req: Request, { params }: Ctx) {
  const denied = await notAdmin();
  if (denied) return denied;
  const state = await customPlanState((await params).id);
  return state ? NextResponse.json(state) : NextResponse.json({ error: "Account not found" }, { status: 404 });
}

export async function PUT(req: Request, { params }: Ctx) {
  const denied = await notAdmin();
  if (denied) return denied;
  const parsed = adminCustomPlanSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  return reply(await saveCustomPlan((await params).id, parsed.data));
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const denied = await notAdmin();
  if (denied) return denied;
  return reply(await endCustomPlan((await params).id));
}
