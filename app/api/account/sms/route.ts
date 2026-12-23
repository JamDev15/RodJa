import { NextResponse } from "next/server";
import { z } from "zod";
import { currentActor } from "@/lib/collections/actor";
import { prisma } from "@/lib/prisma";
import { sealSecret } from "@/lib/secret-box";
import { SENDER_NAME_PATTERN, semaphoreAccountInfo, accountGateway } from "@/lib/sms";
import { formatZodError } from "@/lib/validations";

const schema = z.object({
  // Omit to keep the saved key and only change the sender name.
  apiKey: z.string().trim().min(10, "That doesn't look like a Semaphore API key").max(200).optional(),
  // Empty / null = no sender name, so Semaphore uses this account's default.
  senderName: z.string().trim().max(11).nullable().optional(),
});

async function owner() {
  const actor = await currentActor();
  if (!actor || actor.kind !== "ADMIN") return null;
  return actor;
}

/** The landlord's own Semaphore connection (never the key itself), with live credits. */
export async function GET() {
  const actor = await owner();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const row = await prisma.smsGateway.findUnique({ where: { accountId: actor.accountId } });
  if (!row) return NextResponse.json({ connected: false });
  const own = await accountGateway(actor.accountId);
  const info = own ? await semaphoreAccountInfo(own.apiKey) : { ok: false as const, error: "The saved key can't be read any more — enter it again" };
  return NextResponse.json({ connected: true, last4: row.apiKeyLast4, senderName: row.senderName, info });
}

/** Connects or updates the landlord's Semaphore account. Only the account owner can. */
export async function PUT(req: Request) {
  const actor = await owner();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.role !== "LANDLORD") return NextResponse.json({ error: "Only the account owner can change SMS settings" }, { status: 403 });

  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid body" }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });

  const senderName = parsed.data.senderName ? parsed.data.senderName : null;
  if (senderName && !SENDER_NAME_PATTERN.test(senderName)) {
    return NextResponse.json({ error: "Sender name: 3–11 letters or numbers, exactly as Semaphore approved it" }, { status: 400 });
  }

  const existing = await prisma.smsGateway.findUnique({ where: { accountId: actor.accountId } });
  const apiKey = parsed.data.apiKey;
  if (!apiKey && !existing) return NextResponse.json({ error: "Enter your Semaphore API key" }, { status: 400 });

  let info = null;
  if (apiKey) {
    info = await semaphoreAccountInfo(apiKey);
    if (!info.ok) return NextResponse.json({ error: info.error }, { status: 400 });
  }

  const data = {
    senderName,
    ...(apiKey ? { apiKeyCipher: sealSecret(apiKey), apiKeyLast4: apiKey.slice(-4) } : {}),
  };
  const row = existing
    ? await prisma.smsGateway.update({ where: { accountId: actor.accountId }, data })
    : await prisma.smsGateway.create({ data: { accountId: actor.accountId, senderName, apiKeyCipher: sealSecret(apiKey!), apiKeyLast4: apiKey!.slice(-4) } });

  return NextResponse.json({ connected: true, last4: row.apiKeyLast4, senderName: row.senderName, info });
}

/** Disconnects it; texts go back to the platform account. */
export async function DELETE() {
  const actor = await owner();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.role !== "LANDLORD") return NextResponse.json({ error: "Only the account owner can change SMS settings" }, { status: 403 });
  await prisma.smsGateway.deleteMany({ where: { accountId: actor.accountId } });
  return NextResponse.json({ connected: false });
}
