import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { cloneAccountFeatures } from "@/lib/admin-clone-account";

/** Platform admin: create a new account with the same features as this one. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session || (session.user as { role?: string } | undefined)?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  const s = (k: string) => (typeof body[k] === "string" ? (body[k] as string) : "");
  try {
    const result = await cloneAccountFeatures(id, {
      name: s("name"),
      ownerName: s("ownerName"),
      email: s("email"),
      password: s("password"),
      phone: s("phone") || null,
      copyProperties: body.copyProperties === true,
      lifetimeAccess: body.lifetimeAccess === true ? true : undefined,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn't create the account";
    if (!(err instanceof Error) || /prisma|database/i.test(message)) console.error("[admin clone]", err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
