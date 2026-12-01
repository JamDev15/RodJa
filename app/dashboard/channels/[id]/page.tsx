import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { currentActor } from "@/lib/collections/actor";
import { BillingError } from "@/lib/collections/errors";
import { channelDetail } from "@/lib/channels";
import { channelTenantOptions } from "@/lib/channel-tenants";
import { ChannelAvatar, ChannelChat } from "@/components/channels/channel-chat";
import { ChannelAdminPanel } from "@/components/channels/channel-admin-panel";

export default async function ChannelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await currentActor();
  if (!actor || actor.kind !== "ADMIN") redirect("/login");
  const d = await channelDetail(actor, id).catch((e) => {
    if (e instanceof BillingError) notFound();
    throw e;
  });
  const memberIds = d.members.map((m) => m.tenantId);
  const tenants = await channelTenantOptions(actor.accountId, memberIds);
  const iso = <T extends { sentAt: Date }>(m: T) => ({ ...m, sentAt: m.sentAt.toISOString() });

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Link href="/dashboard/channels" className="text-th-muted hover:text-th-ink" aria-label="Back to channels"><ArrowLeft className="h-5 w-5" /></Link>
        <ChannelAvatar name={d.channel.name} photoFileId={d.channel.photoFileId} size={44} />
        <div className="min-w-0">
          <h1 className="truncate text-xl font-bold text-th-ink">{d.channel.name}</h1>
          <p className="truncate text-sm text-th-muted">
            {d.members.length} tenant{d.members.length === 1 ? "" : "s"}
            {d.channel.tenantsCanPost ? "" : " · announcements only"}
            {d.channel.archived ? " · archived" : ""}
            {d.channel.description ? ` · ${d.channel.description}` : ""}
          </p>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <ChannelChat
          channelId={d.channel.id}
          viewer="ADMIN"
          viewerId={actor.id}
          initial={d.messages.map(iso)}
          canPost={d.canPost}
          readOnlyNote="This channel is archived. Unarchive it in Settings to post again."
        />
        <ChannelAdminPanel
          channel={d.channel}
          memberIds={memberIds}
          memberNames={d.members.map((m) => `${m.name} (Room ${m.room})`)}
          tenants={tenants}
          scheduled={d.scheduled.map(iso)}
          schedules={d.schedules.map((s) => ({ ...s, nextRunAt: s.nextRunAt.toISOString() }))}
        />
      </div>
    </div>
  );
}
