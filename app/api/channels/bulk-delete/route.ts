import { channelRoute, jsonBody } from "@/lib/channels-http";
import { deleteChannel } from "@/lib/channels";
import { invalid } from "@/lib/collections/errors";

/**
 * Deletes several channels at once (body: { ids: string[] }), with their
 * messages. Office only (deleteChannel checks each one belongs to the
 * account); ids that aren't found are skipped.
 */
export async function POST(req: Request) {
  const body = (await jsonBody(req).catch(() => ({}))) as { ids?: unknown };
  return channelRoute(async (actor) => {
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter((x): x is string => typeof x === "string"))] : [];
    if (ids.length === 0) throw invalid("Select at least one channel");
    if (ids.length > 200) throw invalid("Too many channels at once");
    let deleted = 0;
    const skipped: string[] = [];
    for (const id of ids) {
      try {
        await deleteChannel(actor, id);
        deleted++;
      } catch (err) {
        const status = (err as { status?: number }).status;
        if (status === 401 || status === 403) throw err;
        skipped.push(id);
      }
    }
    return { deleted, skipped };
  });
}
