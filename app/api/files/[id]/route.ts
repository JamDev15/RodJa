import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { currentActor } from "@/lib/collections/actor";
import { canReadFileAsync, readFileBytes } from "@/lib/collections/files";

/**
 * The only way to read billing evidence. Checks the caller against the file
 * (owning account's admins, or the tenant it belongs to) on every request.
 *
 * The browser may keep a copy but must ask here before showing it again
 * ("no-cache"). If the caller is still allowed, the answer is a short 304 and
 * the file isn't downloaded from storage again. ID documents are never kept.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/files/[id]">) {
  const { id } = await ctx.params;
  const actor = await currentActor();
  const file = await prisma.storedFile.findUnique({ where: { id } });
  // Same response for "missing" and "not yours", so ids can't be probed.
  if (!file || !(await canReadFileAsync(actor, file))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const keepCopy = file.purpose !== "OCCUPANT_ID" && file.purpose !== "OCCUPANT_PHOTO";
  const etag = `"${file.id}-${file.sizeBytes}"`;
  const cacheHeaders: Record<string, string> = keepCopy ? { "Cache-Control": "private, no-cache", ETag: etag } : { "Cache-Control": "private, no-store" };
  if (keepCopy && req.headers.get("if-none-match")?.split(",").some((t) => t.trim().replace(/^W\//, "") === etag)) {
    return new NextResponse(null, { status: 304, headers: cacheHeaders });
  }
  const bytes = await readFileBytes(file);
  if (!bytes) return NextResponse.json({ error: "File unavailable" }, { status: 502 });
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": `${/word|spreadsheet/.test(file.mimeType) ? "attachment" : "inline"}; filename="${file.fileName.replace(/"/g, "").replace(/[^\x20-\x7E]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      ...cacheHeaders,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
