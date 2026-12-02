import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { formatZodError } from "@/lib/validations";
import { setupBillReminders } from "@/lib/bill-reminder-setup";

const schema = z.object({
  bills: z.array(z.enum(["rent", "electric", "water"])).min(1, "Pick at least one bill"),
  daysBefore: z.coerce.number().int().min(0).max(30),
  onDue: z.boolean(),
  daysAfter: z.coerce.number().int().min(0).max(60),
  channels: z.array(z.enum(["email", "sms", "in_app"])).min(1, "Pick at least one way to send"),
  alsoOwner: z.boolean(),
  tenantIds: z.array(z.string().min(1).max(40)).max(500).nullable(),
  turnOffBuiltIn: z.boolean(),
});

/** Owner: create/update rent, electricity and water reminders in one go. */
export async function POST(req: Request) {
  const session = await auth();
  const accountId = (session?.user as { accountId?: string } | undefined)?.accountId;
  if (!accountId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  try {
    return NextResponse.json(await setupBillReminders(accountId, parsed.data));
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}
