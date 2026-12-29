import { test } from "node:test";
import assert from "node:assert/strict";
import { decode } from "next-auth/jwt";
import { issueMobileSession, sessionCookieName, MOBILE_SESSION_MAX_AGE } from "../../lib/mobile-session";

process.env.AUTH_SECRET ??= "test-secret";

test("cookie name follows https like Auth.js", () => {
  assert.equal(sessionCookieName("https://www.tenant-hub.app/api/auth/mobile"), "__Secure-authjs.session-token");
  assert.equal(sessionCookieName("http://localhost:3000/api/auth/mobile"), "authjs.session-token");
});

test("a landlord token decodes like a website session", async () => {
  const now = Date.now();
  const s = await issueMobileSession({ id: "acc1", name: "Jam", email: "jam@example.com", role: "LANDLORD", accountId: "acc1", accountName: "Dawson" }, "https://www.tenant-hub.app/api/auth/mobile", now);
  assert.equal(s.cookieName, "__Secure-authjs.session-token");
  const t = await decode({ token: s.token, secret: process.env.AUTH_SECRET!, salt: s.cookieName });
  assert.ok(t);
  assert.equal(t.sub, "acc1");
  assert.equal(t.role, "LANDLORD");
  assert.equal(t.accountId, "acc1");
  assert.equal(t.accountName, "Dawson");
  assert.equal(t.tenantId, undefined);
  assert.equal(t.memberCheckedAt, undefined);
  assert.ok(Math.abs(Number(t.exp) - Math.floor(now / 1000) - MOBILE_SESSION_MAX_AGE) <= 5);
});

test("a tenant token carries the tenant and the member check time", async () => {
  const s = await issueMobileSession({ id: "t1", name: "Ana", role: "TENANT", tenantId: "t1", accountId: "acc1" }, "https://www.tenant-hub.app/x", 1000);
  const t = await decode({ token: s.token, secret: process.env.AUTH_SECRET!, salt: s.cookieName });
  assert.equal(t?.role, "TENANT");
  assert.equal(t?.tenantId, "t1");
  assert.equal(t?.memberCheckedAt, 1000);
});

test("a token made for one cookie name doesn't open the other", async () => {
  const s = await issueMobileSession({ id: "a", role: "LANDLORD", accountId: "a" }, "https://www.tenant-hub.app/x");
  await assert.rejects(decode({ token: s.token, secret: process.env.AUTH_SECRET!, salt: "authjs.session-token" }));
});
