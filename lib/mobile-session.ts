import { encode } from "next-auth/jwt";

// The TenantHub Android app signs in through /api/auth/mobile and gets the same
// session token the website keeps in its cookie. The app sends it back as that
// cookie on every request, so every existing API route and its checks work for
// the app unchanged (proxy.ts, auth(), currentActor()).

/** Same as the `session.maxAge` in lib/auth.ts: 60 days. */
export const MOBILE_SESSION_MAX_AGE = 60 * 24 * 60 * 60;

/** Roles that can use the Android app. Super admins and caretakers use the website. */
export const MOBILE_ROLES = ["LANDLORD", "STAFF", "TENANT"] as const;
export type MobileRole = (typeof MOBILE_ROLES)[number];

export interface MobileUser {
  id: string;
  name?: string | null;
  email?: string | null;
  role: string;
  accountId?: string | null;
  accountName?: string | null;
  tenantId?: string | null;
  occupantId?: string | null;
}

/** Auth.js names the cookie by whether the site is served over https. */
export function sessionCookieName(requestUrl: string): string {
  const secure = new URL(requestUrl).protocol === "https:";
  return secure ? "__Secure-authjs.session-token" : "authjs.session-token";
}

function authSecret(): string {
  const s = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET is not set");
  return s;
}

/** A session token with the same fields the jwt callback in lib/auth.ts sets. */
export async function issueMobileSession(user: MobileUser, requestUrl: string, now = Date.now()) {
  const cookieName = sessionCookieName(requestUrl);
  const token = await encode({
    salt: cookieName,
    secret: authSecret(),
    maxAge: MOBILE_SESSION_MAX_AGE,
    token: {
      sub: user.id,
      name: user.name ?? undefined,
      email: user.email ?? undefined,
      role: user.role,
      accountId: user.accountId ?? undefined,
      accountName: user.accountName ?? undefined,
      tenantId: user.tenantId ?? undefined,
      occupantId: user.occupantId ?? undefined,
      ...(user.tenantId || user.occupantId ? { memberCheckedAt: now } : {}),
    },
  });
  return { token, cookieName, expiresAt: new Date(now + MOBILE_SESSION_MAX_AGE * 1000).toISOString() };
}
