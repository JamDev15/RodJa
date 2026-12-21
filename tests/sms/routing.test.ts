// Which Semaphore account a text uses, and that saved API keys round-trip.
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.AUTH_SECRET ??= "test-secret";
process.env.DATABASE_URL ??= "postgresql://u:p@localhost:5432/none";

test("landlord texts use the landlord's own Semaphore account; platform texts don't", async () => {
  const { usesAccountGateway } = await import("@/lib/sms");
  const a = "acc1";
  assert.equal(usesAccountGateway({ accountId: a, recipientType: "tenant", category: "reminder" }), true);
  assert.equal(usesAccountGateway({ accountId: a, recipientType: "tenant", category: "system" }), true);
  assert.equal(usesAccountGateway({ accountId: a, recipientType: "owner", category: "automation" }), true);
  assert.equal(usesAccountGateway({ accountId: a, recipientType: "owner", category: "billing" }), false);
  assert.equal(usesAccountGateway({ accountId: a, recipientType: "owner", category: "trial" }), false);
  assert.equal(usesAccountGateway({ accountId: a, recipientType: "lead", category: "workflow" }), false);
  assert.equal(usesAccountGateway({ recipientType: "tenant", category: "reminder" }), false);
  assert.equal(usesAccountGateway(undefined), false);
});

test("API keys are sealed and opened back, and tampering is caught", async () => {
  const { sealSecret, openSecret } = await import("@/lib/secret-box");
  const sealed = sealSecret("abc123def456ghi789");
  assert.notEqual(sealed, "abc123def456ghi789");
  assert.equal(openSecret(sealed), "abc123def456ghi789");
  assert.equal(openSecret(sealed.slice(0, -2) + "xx"), null);
  assert.equal(openSecret("garbage"), null);
});
