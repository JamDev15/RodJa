import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { changePlan } from "@/lib/change-plan";
import { billingUpgradeSchema, formatZodError } from "@/lib/validations";

export async function POST(req: Request) {
  const session = await auth();
  const accountId = (session?.user as { accountId?: string } | undefined)?.accountId;
  if (!accountId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = billingUpgradeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }
  const result = await changePlan(accountId, parsed.data.planId);
  return result.ok ? NextResponse.json(result) : NextResponse.json({ error: result.error }, { status: 400 });
}
