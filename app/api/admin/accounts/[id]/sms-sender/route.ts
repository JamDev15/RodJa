import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SENDER_NAME_PATTERN } from "@/lib/sms";

const bodySchema = z.object({
  // Empty / null clears it, so the landlord's texts go back to the default name.
  name: z.string().trim().max(11).nullable(),
});

/**
 * Platform admin only: sets the SMS sender name a landlord's texts to their
 * tenants go out as. Only set a name here after Semaphore has approved it —
 * Semaphore rejects texts from names it hasn't approved.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session || (session.user as { role?: string } | undefined)?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Sender names are at most 11 characters" }, { status: 400 });
  }
  const name = parsed.data.name || null;
  if (name && !SENDER_NAME_PATTERN.test(name)) {
    return NextResponse.json({ error: "Use 3–11 letters or numbers, exactly as Semaphore approved it" }, { status: 400 });
  }

  const account = await prisma.account.findUnique({ where: { id }, select: { id: true } });
  if (!account) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (name) {
    await prisma.smsSenderName.upsert({ where: { accountId: id }, create: { accountId: id, name }, update: { name } });
  } else {
    await prisma.smsSenderName.deleteMany({ where: { accountId: id } });
  }
  return NextResponse.json({ name });
}
