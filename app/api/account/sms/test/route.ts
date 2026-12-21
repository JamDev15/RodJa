import { NextResponse } from "next/server";
import { z } from "zod";
import { currentActor } from "@/lib/collections/actor";
import { prisma } from "@/lib/prisma";
import { sendSMS } from "@/lib/sms";

const schema = z.object({ phone: z.string().trim().regex(/^(\+?63|0)9\d{9}$/, "Enter a PH mobile number, e.g. 09171234567") });

/**
 * Sends one test text the same way tenant texts go out (the landlord's own
 * Semaphore account if connected, else the platform's) and records the result.
 */
export async function POST(req: Request) {
  const actor = await currentActor();
  if (!actor || actor.kind !== "ADMIN") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid body" }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid phone" }, { status: 400 });

  const account = await prisma.account.findUnique({ where: { id: actor.accountId }, select: { name: true } });
  const ok = await sendSMS(parsed.data.phone, `TenantHub test: SMS from ${account?.name ?? "your account"} is working.`, {
    accountId: actor.accountId,
    recipientType: "tenant",
    recipientName: "Test text",
    category: "system",
  });
  const last = await prisma.messageLog.findFirst({
    where: { accountId: actor.accountId, channel: "sms", to: parsed.data.phone },
    orderBy: { createdAt: "desc" },
    select: { error: true },
  });
  const note = ok ? "Sent" : last?.error ?? "Failed";
  await prisma.smsGateway.updateMany({ where: { accountId: actor.accountId }, data: { lastTestAt: new Date(), lastTestOk: ok, lastTestNote: note.slice(0, 300) } });
  return NextResponse.json({ ok, note }, { status: ok ? 200 : 502 });
}
