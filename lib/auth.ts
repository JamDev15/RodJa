import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { prisma } from "@/lib/prisma";
const MEMBER_RECHECK_MS = 5 * 60 * 1000;
import bcrypt from "bcryptjs";
import { isRateLimited, recordFailedAttempt, clearAttempts, getClientIp } from "@/lib/rate-limit";

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Credentials({
      id: "landlord",
      name: "Landlord",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, request) {
        if (!credentials?.email || !credentials?.password) return null;
        const email = (credentials.email as string).toLowerCase().trim();
        const ip = getClientIp(request);
        const identifier = `landlord:${email}:${ip}`;

        if (await isRateLimited(identifier)) {
          throw new Error("Too many attempts. Please try again later.");
        }

        // Check SuperAdmin
        const superAdmin = await prisma.superAdmin.findUnique({
          where: { email },
        });
        if (superAdmin) {
          const valid = await bcrypt.compare(
            credentials.password as string,
            superAdmin.password
          );
          if (!valid) {
            await recordFailedAttempt(identifier);
            return null;
          }
          await clearAttempts(identifier);
          return {
            id: superAdmin.id,
            email: superAdmin.email,
            name: superAdmin.name,
            role: "SUPER_ADMIN",
          };
        }

        // Check Account (Landlord)
        const account = await prisma.account.findUnique({
          where: { email },
        });
        if (account) {
          if (!account.isActive) throw new Error("Account suspended");
          const valid = await bcrypt.compare(
            credentials.password as string,
            account.password
          );
          if (!valid) {
            await recordFailedAttempt(identifier);
            return null;
          }
          await clearAttempts(identifier);
          return {
            id: account.id,
            email: account.email,
            name: account.ownerName,
            role: "LANDLORD",
            accountId: account.id,
            accountName: account.name,
          };
        }

        // Check Staff User
        const user = await prisma.user.findUnique({
          where: { email },
        });
        if (user) {
          const valid = await bcrypt.compare(
            credentials.password as string,
            user.password
          );
          if (!valid) {
            await recordFailedAttempt(identifier);
            return null;
          }
          await clearAttempts(identifier);
          return {
            id: user.id,
            email: user.email,
            name: user.name,
            // CARETAKER users only get meter entry (see proxy.ts); every
            // other user keeps the existing full STAFF access.
            role: user.role === "CARETAKER" ? "CARETAKER" : "STAFF",
            accountId: user.accountId,
          };
        }

        await recordFailedAttempt(identifier);
        return null;
      },
    }),
    Credentials({
      id: "magic-link",
      name: "Magic Link",
      credentials: {
        token: { label: "Token", type: "text" },
      },
      async authorize(credentials, request) {
        if (!credentials?.token) return null;
        const ip = getClientIp(request);
        const identifier = `magic-link:${ip}`;

        if (await isRateLimited(identifier)) {
          throw new Error("Too many attempts. Please try again later.");
        }

        const loginToken = await prisma.loginToken.findUnique({
          where: { token: credentials.token as string },
        });
        if (!loginToken || loginToken.usedAt || loginToken.expiresAt < new Date()) {
          await recordFailedAttempt(identifier);
          return null;
        }

        const account = await prisma.account.findUnique({ where: { id: loginToken.accountId } });
        if (!account || !account.isActive) {
          await recordFailedAttempt(identifier);
          return null;
        }

        await prisma.loginToken.update({ where: { id: loginToken.id }, data: { usedAt: new Date() } });
        await clearAttempts(identifier);
        return {
          id: account.id,
          email: account.email,
          name: account.ownerName,
          role: "LANDLORD",
          accountId: account.id,
          accountName: account.name,
        };
      },
    }),
    Credentials({
      id: "tenant",
      name: "Tenant",
      credentials: {
        phone: { label: "Phone", type: "text" },
        pin: { label: "PIN", type: "password" },
      },
      async authorize(credentials, request) {
        if (!credentials?.phone || !credentials?.pin) return null;
        const phone = (credentials.phone as string).trim();
        const pin = credentials.pin as string;
        const ip = getClientIp(request);
        const identifier = `tenant:${phone}:${ip}`;

        if (await isRateLimited(identifier)) {
          throw new Error("Too many attempts. Please try again later.");
        }

        const tenant = await prisma.tenant.findUnique({
          where: { phone },
          include: { unit: { include: { property: true } } },
        });
        if (!tenant || !tenant.isActive) {
          // Not a tenant: maybe a household member with their own login.
          // They sign in to the tenant's portal under their own name.
          const { verifyMemberLogin } = await import("@/lib/household"); // lazy: avoids an import cycle via actor.ts
          const member = await verifyMemberLogin(phone, pin);
          if (member) {
            await clearAttempts(identifier);
            return {
              id: member.tenant.id,
              name: member.name,
              email: member.email ?? undefined,
              role: "TENANT",
              tenantId: member.tenant.id,
              occupantId: member.id,
              unitId: member.tenant.unitId,
              accountId: member.tenant.unit.property.accountId,
            };
          }
          await recordFailedAttempt(identifier);
          return null;
        }

        // portalPin is bcrypt-hashed going forward; transparently upgrade
        // any legacy plaintext PIN on successful login.
        let valid: boolean;
        if (tenant.portalPin.startsWith("$2")) {
          valid = await bcrypt.compare(pin, tenant.portalPin);
        } else {
          valid = tenant.portalPin === pin;
          if (valid) {
            await prisma.tenant.update({
              where: { id: tenant.id },
              data: { portalPin: await bcrypt.hash(pin, 10) },
            });
          }
        }
        if (!valid) {
          await recordFailedAttempt(identifier);
          return null;
        }
        await clearAttempts(identifier);
        return {
          id: tenant.id,
          name: tenant.name,
          email: tenant.email ?? undefined,
          role: "TENANT",
          tenantId: tenant.id,
          unitId: tenant.unitId,
          accountId: tenant.unit.property.accountId,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.role = (user as any).role;
        token.accountId = (user as any).accountId;
        token.tenantId = (user as any).tenantId;
        token.occupantId = (user as any).occupantId;
        token.accountName = (user as any).accountName;
        if (token.occupantId || token.tenantId) token.memberCheckedAt = Date.now();
      }
      // A household member's login ends as soon as the owner turns it off or
      // they move out (checked at most every few minutes).
      if (token.occupantId && Date.now() - Number(token.memberCheckedAt ?? 0) > MEMBER_RECHECK_MS) {
        const { memberStillActive } = await import("@/lib/household");
        if (!(await memberStillActive(String(token.occupantId), String(token.tenantId)))) return null;
        token.memberCheckedAt = Date.now();
      }
      // Same for the tenant's own login: it ends once the tenant is deleted
      // or no longer active, so the portal never shows an old record.
      if (token.role === "TENANT" && !token.occupantId && token.tenantId && Date.now() - Number(token.memberCheckedAt ?? 0) > MEMBER_RECHECK_MS) {
        const { tenantStillActive } = await import("@/lib/household");
        if (!(await tenantStillActive(String(token.tenantId)))) return null;
        token.memberCheckedAt = Date.now();
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).role = token.role;
        (session.user as any).id = token.sub;
        (session.user as any).accountId = token.accountId;
        (session.user as any).tenantId = token.tenantId;
        (session.user as any).occupantId = token.occupantId;
        (session.user as any).accountName = token.accountName;
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  // Explicit rather than relying on the framework default: stay signed in
  // for 60 days of inactivity, only ending on an actual sign-out. Without
  // this, some browsers/devices are more aggressive about treating an
  // implicit/unstated expiry as a session-only cookie and drop it on close.
  session: { strategy: "jwt", maxAge: 60 * 24 * 60 * 60 },
  trustHost: true,
});
