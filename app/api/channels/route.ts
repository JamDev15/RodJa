import { channelRoute } from "@/lib/channels-http";
import { createChannel, listChannels } from "@/lib/channels";
import { formFile, formValues } from "@/lib/operations/http";

export async function GET() {
  return channelRoute((actor) => listChannels(actor));
}

/** New channel (multipart: name, description, tenantsCanPost, tenantIds as JSON, optional photo). Office only. */
export async function POST(req: Request) {
  return channelRoute(async (actor) => {
    const form = await formValues(req);
    let tenantIds: unknown = [];
    try { tenantIds = JSON.parse(String(form.get("tenantIds") ?? "[]")); } catch { tenantIds = []; }
    return createChannel(actor, {
      name: form.get("name"),
      description: form.get("description"),
      tenantsCanPost: form.get("tenantsCanPost"),
      tenantIds,
      photo: formFile(form, "photo", false),
    });
  }, 201);
}
