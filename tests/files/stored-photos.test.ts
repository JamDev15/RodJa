// Database-backed tests for how photos are stored and replaced.
//
//   TEST_DATABASE_URL=postgresql://... npm run test:integration
//
// Storage is a stand-in for Supabase, so nothing leaves this computer.

import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import sharp from "sharp";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test("stored photo tests skipped (set TEST_DATABASE_URL)", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = url;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://storage.example.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
  run();
}

function run() {
  let prisma: typeof import("@/lib/prisma").prisma;
  let files: typeof import("@/lib/collections/files");
  const bucket = new Map<string, Buffer>();
  const realFetch = globalThis.fetch;
  const accountId = `photos-${Date.now().toString(36)}`;
  const actor = { kind: "ADMIN", id: "o", role: "LANDLORD", accountId } as const;
  let big: Buffer;

  before(async () => {
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const path = String(input).split("/collections-private/")[1];
      assert.ok(path, `unexpected request to ${String(input)}`);
      if (init?.method === "POST") {
        bucket.set(path, Buffer.from(init.body as Uint8Array));
        return new Response("{}");
      }
      const hit = bucket.get(path);
      return hit ? new Response(new Uint8Array(hit)) : new Response("", { status: 404 });
    }) as typeof fetch;
    prisma = (await import("@/lib/prisma")).prisma;
    files = await import("@/lib/collections/files");
    big = await sharp(crypto.randomBytes(500 * 375 * 3), { raw: { width: 500, height: 375, channels: 3 } }).resize(4000, 3000).jpeg({ quality: 88 }).toBuffer();
  });
  after(async () => {
    globalThis.fetch = realFetch;
    await prisma?.storedFile.deleteMany({ where: { accountId } });
    await prisma?.$disconnect();
  });

  const store = (purpose: "PAYMENT_PROOF" | "PAYMENT_QR") =>
    files.storeFile({ actor, accountId, propertyId: null, tenantId: null, purpose, file: new File([new Uint8Array(big)], "IMG_1.jpeg", { type: "image/jpeg" }) });

  test("payment proofs are stored small, with the hash of the upload; QR codes are untouched", async () => {
    const proof = await store("PAYMENT_PROOF");
    assert.ok(proof.sizeBytes < big.length / 4);
    assert.equal(proof.fileName, "IMG_1.jpg");
    assert.equal(proof.sha256, crypto.createHash("sha256").update(big).digest("hex"));
    const row = await prisma.storedFile.findUniqueOrThrow({ where: { id: proof.id } });
    assert.equal((await files.readFileBytes(row))?.byteLength, proof.sizeBytes);
    assert.equal((await store("PAYMENT_QR")).sizeBytes, big.length);
  });

  test("an old large photo is replaced by a small copy and its original is kept", async () => {
    bucket.set("old/proof.jpg", big);
    const old = await prisma.storedFile.create({
      data: { accountId, purpose: "PAYMENT_PROOF", fileName: "old.jpg", mimeType: "image/jpeg", sizeBytes: big.length, sha256: "original", storage: "SUPABASE_PRIVATE", objectPath: "old/proof.jpg", uploadedBy: "o", uploadedByRole: "LANDLORD", createdAt: new Date("2026-12-15") },
    });
    assert.deepEqual(await files.shrinkOldPhotos(), { shrunk: 1, failed: 0 });
    const now = await prisma.storedFile.findUniqueOrThrow({ where: { id: old.id } });
    assert.ok(now.sizeBytes < big.length / 4);
    assert.equal(now.sha256, "original");
    assert.equal((await files.readFileBytes(now))?.byteLength, now.sizeBytes);
    assert.equal(bucket.get("old/proof.jpg")?.length, big.length);
    assert.deepEqual(await files.shrinkOldPhotos(), { shrunk: 0, failed: 0 }, "nothing left to do the next day");
  });
}
