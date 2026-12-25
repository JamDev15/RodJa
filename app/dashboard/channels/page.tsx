import Link from "next/link";
import { redirect } from "next/navigation";
import { MessagesSquare, Plus } from "lucide-react";
import { ChannelsList } from "@/components/channels/channels-list";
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
          <h1 className="text-2xl font-bold text-th-ink">Group chats</h1>
          <p className="text-sm text-th-muted">Talk to many tenants at once. They see them in their portal under Chat.</p>
        </div>
        <Link href="/dashboard/channels/new" className="inline-flex items-center justify-center gap-2 rounded-lg bg-th-brand px-4 py-2 text-sm font-medium text-th-on-brand hover:bg-th-brand-hover">
          <Plus className="h-4 w-4" /> New group chat
        </Link>
      </div>
      <RoomChannelsButton properties={properties} />

      {active.length === 0 ? (
        <div className="rounded-xl border border-dashed border-th-line p-10 text-center">
          <MessagesSquare className="mx-auto h-8 w-8 text-th-faint" />
          <p className="mt-2 font-medium text-th-ink">No group chats yet</p>
          <p className="mt-1 text-sm text-th-muted">Create one for a building, a floor, or all your tenants.</p>
        </div>
      ) : (
        <ChannelsList
          rows={active.map((c) => ({
            id: c.id,
            name: c.name,
            photoFileId: c.photoFileId,
            memberCount: c.memberCount,
            preview: c.lastMessage ? `${c.lastMessage.senderName}: ${c.lastMessage.body}` : c.description ?? "No messages yet",
            when: c.lastMessage ? ago(c.lastMessage.sentAt) : null,
            unread: c.unread,
          }))}
        />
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
        For a private conversation with one tenant, use <Link href="/dashboard/operations/inbox" className="underline">Communicate › Messages</Link>.
      </p>
    </div>
  );
}
