import sharp from "sharp";

type Kind = { mime: string; ext: string };

/** Longest side of a stored photo. Enough to read a receipt or meter at full screen. */
const MAX_SIDE = 1600;
/** Photos already this small are kept as they are. */
export const SMALL_ENOUGH_BYTES = 300 * 1024;

/**
 * Makes a photo smaller before it is stored. Phone photos are often 3-5 MB,
 * and every view downloads the whole file from storage.
 * The capture date and other photo details are kept. Returns null when the
 * original should be stored instead: not a photo, already small, animated,
 * unreadable, or no smaller after trying. Never throws, so a photo that
 * can't be shrunk is still accepted.
 */
export async function shrinkPhoto(bytes: Uint8Array, kind: Kind): Promise<{ bytes: Buffer; kind: Kind } | null> {
  if (!kind.mime.startsWith("image/") || bytes.byteLength <= SMALL_ENOUGH_BYTES) return null;
  try {
    const image = sharp(bytes);
    const { pages } = await image.metadata();
    if ((pages ?? 1) > 1) return null;
    const out = await image
      .rotate() // turn it the right way up, as the phone recorded it
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .keepExif()
      .jpeg({ quality: 80, mozjpeg: true })
      .toBuffer();
    return out.length < bytes.byteLength ? { bytes: out, kind: { mime: "image/jpeg", ext: "jpg" } } : null;
  } catch (err) {
    console.error("Could not shrink a photo; storing it as uploaded:", err);
    return null;
  }
}
