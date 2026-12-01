import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { currentActor } from "@/lib/collections/actor";
import { BillingError } from "@/lib/collections/errors";
import { channelDetail } from "@/lib/channels";
import { disabledFeatures } from "@/lib/features";
import { ChannelAvatar, ChannelChat } from "@/components/channels/channel-chat";

export default async function TenantChannelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await currentActor();
  if (!actor || actor.kind !== "TENANT") redirect("/tenant/login");
  if ((await disabledFeatures(actor.accountId)).has("channels")) notFound();
  const d = await channelDetail(actor, id).catch((e) => {
    if (e instanceof BillingError) notFound();
    throw e;
  });
  if (d.channel.archived) notFound();

  return (
    <div className="space-y-3">
      <Link href="/tenant/chat" className="text-sm text-th-accent hover:underline">← Chat</Link>
      <div className="flex items-center gap-3">
        <ChannelAvatar name={d.channel.name} photoFileId={d.channel.photoFileId} size={40} />
        <div className="min-w-0">
          <h1 className="truncate text-lg font-bold text-th-ink">{d.channel.name}</h1>
          <p className="truncate text-xs text-th-muted">
            {d.members.length} member{d.members.length === 1 ? "" : "s"} + the office
            {d.channel.description ? ` · ${d.channel.description}` : ""}
          </p>
        </div>
      </div>
      <ChannelChat
        channelId={d.channel.id}
        viewer="TENANT"
        viewerId={actor.occupantId ?? actor.tenantId}
        initial={d.messages.map((m) => ({ ...m, sentAt: m.sentAt.toISOString() }))}
        canPost={d.canPost}
      />
    </div>
  );
}
