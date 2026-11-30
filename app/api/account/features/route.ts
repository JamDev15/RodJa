import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { isOptionalFeature, setFeature } from "@/lib/features";

/** Switch an optional dashboard feature on or off. Account owner only. */
export async function POST(req: Request) {
  const session = await auth();
  const user = session?.user as any;
  if (!user?.accountId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "LANDLORD") return NextResponse.json({ error: "Only the account owner can change features." }, { status: 403 });

  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid body" }, { status: 400 }); }
  const { feature, enabled } = body ?? {};
  if (typeof feature !== "string" || !isOptionalFeature(feature) || typeof enabled !== "boolean") {
    return NextResponse.json({ error: "Unknown feature" }, { status: 400 });
  }

  try {
    await setFeature(user.accountId, feature, enabled);
  } catch (err) {
    console.error("[features] save failed:", err);
    return NextResponse.json({ error: "Couldn't save. Please try again." }, { status: 500 });
  }
  return NextResponse.json({ feature, enabled });
}
