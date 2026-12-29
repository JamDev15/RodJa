import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import sharp from "sharp";
import { shrinkPhoto, SMALL_ENOUGH_BYTES } from "@/lib/image-shrink";

const JPG = { mime: "image/jpeg", ext: "jpg" };
const PNG = { mime: "image/png", ext: "png" };
/** A detailed picture, so it compresses about as badly as a real photo. */
const photo = (width: number, height: number) => {
  const w = Math.round(width / 8), h = Math.round(height / 8);
  return sharp(crypto.randomBytes(w * h * 3), { raw: { width: w, height: h, channels: 3 } }).resize(width, height);
};

test("a large phone photo is made much smaller, turned upright, and keeps its date", async () => {
  const big = await photo(4000, 3000).jpeg({ quality: 97 }).withExif({ IFD2: { DateTimeOriginal: "2026:12:15 08:00:00" } }).withMetadata({ orientation: 6 }).toBuffer();
  assert.ok(big.length > 1_500_000, `test photo is ${big.length} bytes`);
  const out = await shrinkPhoto(big, JPG);
  assert.ok(out);
  assert.ok(out.bytes.length < big.length / 4, `${big.length} -> ${out.bytes.length}`);
  const m = await sharp(out.bytes).metadata();
  assert.deepEqual([m.format, m.width, m.height], ["jpeg", 1200, 1600]);
  assert.ok((m.orientation ?? 1) === 1, "not turned a second time by the browser");
  assert.ok(m.exif?.includes("2026:12:15 08:00:00"), "capture date kept");
});

test("a large PNG screenshot becomes a JPG on a white background", async () => {
  const png = await photo(1500, 1500).ensureAlpha(0).png().toBuffer();
  const out = await shrinkPhoto(png, PNG);
  assert.equal(out?.kind.mime, "image/jpeg");
  const { data } = await sharp(out!.bytes).raw().toBuffer({ resolveWithObject: true });
  assert.ok(data[0] > 245 && data[1] > 245 && data[2] > 245);
});

test("small photos, PDFs and unreadable images are left as uploaded", async () => {
  assert.equal(await shrinkPhoto(await photo(200, 200).jpeg().toBuffer(), JPG), null);
  assert.equal(await shrinkPhoto(Buffer.alloc(SMALL_ENOUGH_BYTES * 2), { mime: "application/pdf", ext: "pdf" }), null);
  assert.equal(await shrinkPhoto(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), crypto.randomBytes(SMALL_ENOUGH_BYTES * 2)]), JPG), null);
});
