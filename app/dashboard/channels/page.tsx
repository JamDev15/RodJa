import Link from "next/link";
import { redirect } from "next/navigation";
import { MessagesSquare, Plus, Users } from "lucide-react";
import { currentActor } from "@/lib/collections/actor";
import { listChannels } from "@/lib/channels";
import { ChannelAvatar } from "@/components/channels/channel-chat";
import { RoomChannelsButton } from "@/components/channels/room-channels-button";
import { prisma } from "@/lib/prisma";

function ago(d: Date) {
  return new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" }).format(d);
}

export default async function ChannelsPage() {
  const actor = await currentActor();
  if (!actor || actor.kind !== "ADMIN") redirect("/login");
  const channels = await listChannels(actor);
  const active = channels.filter((c) => !c.archived);
  const archived = channels.filter((c) => c.archived);
  const properties = (
    await prisma.property.findMany({ where: { accountId: actor.accountId }, select: { id: true, name: true, _count: { select: { units: { where: { removedAt: null } } } } }, orderBy: { name: "asc" } })
  ).map((p) => ({ id: p.id, name: p.name, rooms: p._count.units }));

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-th-ink">Channels</h1>
          <p className="text-sm text-th-muted">Group chats with your tenants. Tenants see them in their portal under Chat.</p>
        </div>
        <Link href="/dashboard/channels/new" className="inline-flex items-center justify-center gap-2 rounded-lg bg-th-brand px-4 py-2 text-sm font-medium text-th-on-brand hover:bg-th-brand-hover">
          <Plus className="h-4 w-4" /> New channel
        </Link>
      </div>
      <RoomChannelsButton properties={properties} />

      {active.length === 0 ? (
        <div className="rounded-xl border border-dashed border-th-line p-10 text-center">
          <MessagesSquare className="mx-auto h-8 w-8 text-th-faint" />
          <p className="mt-2 font-medium text-th-ink">No channels yet</p>
          <p className="mt-1 text-sm text-th-muted">Create one for a building, a floor, or all your tenants.</p>
        </div>
      ) : (
        <ul className="divide-y divide-th-line overflow-hidden rounded-xl border border-th-line bg-th-surface">
          {active.map((c) => (
            <li key={c.id}>
              <Link href={`/dashboard/channels/${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-th-raised">
                <ChannelAvatar name={c.name} photoFileId={c.photoFileId} size={44} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-medium text-th-ink">{c.name}</p>
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs text-th-faint"><Users className="h-3 w-3" />{c.memberCount}</span>
                  </div>
                  <p className="truncate text-sm text-th-muted">
                    {c.lastMessage ? `${c.lastMessage.senderName}: ${c.lastMessage.body}` : c.description ?? "No messages yet"}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {c.lastMessage && <span className="text-xs text-th-faint">{ago(c.lastMessage.sentAt)}</span>}
                  {c.unread > 0 && <span className="rounded-full bg-th-brand px-2 py-0.5 text-xs font-semibold text-th-on-brand">{c.unread}</span>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {archived.length > 0 && (
        <details className="rounded-xl border border-th-line bg-th-surface">
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-th-muted">Archived ({archived.length})</summary>
          <ul className="divide-y divide-th-line border-t border-th-line">
            {archived.map((c) => (
              <li key={c.id}>
                <Link href={`/dashboard/channels/${c.id}`} className="flex items-center gap-3 px-4 py-2.5 text-sm text-th-muted hover:bg-th-raised">
                  <ChannelAvatar name={c.name} photoFileId={c.photoFileId} size={32} />
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}

      <p className="text-xs text-th-faint">
        For a private conversation with one tenant, use <Link href="/dashboard/operations/inbox" className="underline">Operations › Inbox</Link>.
      </p>
    </div>
  );
}
