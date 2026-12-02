import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { reminderConfigSchema, formatZodError } from "@/lib/validations";

export async function PUT(req: Request) {
  const session = await auth();
  const accountId = (session?.user as any)?.accountId;
  if (!accountId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid body" }, { status: 400 }); }

  const parsed = reminderConfigSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  const { smsEnabled, emailEnabled, inAppEnabled, daysBefore, daysAfter, enabled, billRemindersEnabled } = parsed.data;
  const data = { smsEnabled, emailEnabled, inAppEnabled, daysBefore, daysAfter, enabled, billRemindersEnabled };

  const config = await prisma.reminderConfig.upsert({
    where: { accountId },
    update: data,
    create: { accountId, ...data },
  });
  return NextResponse.json(config);
}
