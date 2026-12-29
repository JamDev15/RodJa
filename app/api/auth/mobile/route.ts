import { NextResponse } from "next/server";
import { verifyLandlordLogin, verifyTenantLogin } from "@/lib/auth";
import { issueMobileSession, MOBILE_ROLES, type MobileUser } from "@/lib/mobile-session";

/**
 * Sign-in for the TenantHub Android app.
 * Body: { mode: "landlord", email, password } or { mode: "tenant", phone, pin }.
 * Returns the session token the app sends back as the session cookie.
 * Public (under /api/auth in proxy.ts); the same rate limits as the website apply.
 */
export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  let user: MobileUser | null;
  try {
    if (body.mode === "tenant") {
      user = (await verifyTenantLogin({ phone: body.phone, pin: body.pin }, req)) as MobileUser | null;
    } else if (body.mode === "landlord") {
      user = (await verifyLandlordLogin({ email: body.email, password: body.password }, req)) as MobileUser | null;
    } else {
      return NextResponse.json({ error: "Choose landlord or tenant sign-in" }, { status: 400 });
    }
  } catch (err) {
    // "Too many attempts…" and "Account suspended" are written for people to read.
    const message = err instanceof Error ? err.message : "Sign-in failed";
    return NextResponse.json({ error: message }, { status: /suspend/i.test(message) ? 403 : 429 });
  }

  if (!user) {
    const wrong = body.mode === "tenant" ? "Wrong phone number or PIN" : "Wrong email or password";
    return NextResponse.json({ error: wrong }, { status: 401 });
  }
  if (!(MOBILE_ROLES as readonly string[]).includes(user.role)) {
    return NextResponse.json({ error: "Please sign in to this account on www.tenant-hub.app" }, { status: 403 });
  }

  const session = await issueMobileSession(user, req.url);
  return NextResponse.json({
    ...session,
    user: { id: user.id, name: user.name ?? null, role: user.role, accountName: user.accountName ?? null },
  });
}
