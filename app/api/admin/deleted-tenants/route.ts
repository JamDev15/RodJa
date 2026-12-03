import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { adminPurgeDeleted } from "@/lib/tenant-trash";

export const maxDuration = 60;

/**
 * Platform admin: permanently delete deleted tenants in every account.
 * Body: { confirm: "DELETE ALL", ids?: string[] } (ids = only those; each must already be deleted).
 */
export async function POST(req: Request) {
  const session = await auth();
  if ((session?.user as { role?: string } | undefined)?.role !== "SUPER_ADMIN") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { confirm?: unknown; ids?: unknown };
  if (body.confirm !== "DELETE ALL") return NextResponse.json({ error: "Type DELETE ALL to confirm" }, { status: 400 });
  const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string").slice(0, 1000) : undefined;
  return NextResponse.json(await adminPurgeDeleted(ids));
}
