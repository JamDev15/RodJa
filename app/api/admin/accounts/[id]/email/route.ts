import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatZodError } from "@/lib/validations";

const schema = z.object({ email: z.string().trim().toLowerCase().email("Enter a valid email address").max(200) });

/**
 * Platform admin: change an owner's login email. They sign in with the new
 * email (same password) and every TenantHub email goes there from now on.
 * All the account's data stays as it is.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session || (session.user as { role?: string } | undefined)?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  const email = parsed.data.email;

  const account = await prisma.account.findUnique({ where: { id }, select: { id: true, email: true } });
  if (!account) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (account.email.toLowerCase() === email) return NextResponse.json({ error: "That's already this account's email" }, { status: 400 });

  // A login email must be unique across owners, staff and platform admins.
  const [owner, staff, admin] = await Promise.all([
    prisma.account.findFirst({ where: { email: { equals: email, mode: "insensitive" }, NOT: { id } }, select: { id: true } }),
    prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } }),
    prisma.superAdmin.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } }),
  ]);
  if (owner || staff || admin) return NextResponse.json({ error: "Another TenantHub login already uses that email" }, { status: 409 });

  const updated = await prisma.account.update({ where: { id }, data: { email }, select: { id: true, email: true } });
  return NextResponse.json({ ...updated, previous: account.email });
}
