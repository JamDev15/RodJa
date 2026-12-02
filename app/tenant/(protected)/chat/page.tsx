import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, Mail, MessagesSquare, Users } from "lucide-react";
import { currentActor } from "@/lib/collections/actor";
import { listChannels } from "@/lib/channels";
import { disabledFeatures } from "@/lib/features";
import { tenantFeaturesEnabled } from "@/lib/operations/messages";
import { ownTenancy } from "@/lib/operations/common";
import { ChannelAvatar } from "@/components/channels/channel-chat";

export default async function TenantChatPage() {
  const actor = await currentActor();
  if (!actor || actor.kind !== "TENANT") redirect("/tenant/login");
  const off = await disabledFeatures(actor.accountId);
  const channels = off.has("channels") ? [] : await listChannels(actor);
  const tenancy = await ownTenancy(actor);
  const privateMessages = await tenantFeaturesEnabled(tenancy.unit.propertyId);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-th-ink">Chat</h1>
        <p className="text-sm text-th-muted">Group chats and messages with your landlord.</p>
      </div>

      {channels.length === 0 ? (
        <div className="rounded-xl border border-dashed border-th-line p-8 text-center">
          <MessagesSquare className="mx-auto h-7 w-7 text-th-faint" />
          <p className="mt-2 text-sm text-th-muted">You haven&apos;t been added to any group chats yet.</p>
          <p className="mt-1 text-xs text-th-faint">When your landlord adds you to one, it shows up here.</p>
        </div>
      ) : (
        <ul className="divide-y divide-th-line overflow-hidden rounded-xl border border-th-line bg-th-surface">
          {channels.map((c) => (
            <li key={c.id}>
              <Link href={`/tenant/chat/${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-th-raised">
                <ChannelAvatar name={c.name} photoFileId={c.photoFileId} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 truncate font-medium text-th-ink">
                    {c.name}
                    <span className="inline-flex items-center gap-0.5 text-xs font-normal text-th-faint"><Users className="h-3 w-3" />{c.memberCount}</span>
                  </p>
                  <p className="truncate text-sm text-th-muted">{c.lastMessage ? `${c.lastMessage.senderName}: ${c.lastMessage.body}` : c.description ?? "No messages yet"}</p>
                </div>
                {c.unread > 0 ? (
                  <span className="rounded-full bg-th-brand px-2 py-0.5 text-xs font-semibold text-th-on-brand">{c.unread}</span>
                ) : (
                  <ChevronRight className="h-4 w-4 text-th-faint" />
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}

      {privateMessages && (
        <Link href="/tenant/messages" className="flex items-center gap-3 rounded-xl border border-th-line bg-th-surface px-4 py-3 hover:bg-th-raised">
          <Mail className="h-5 w-5 text-th-muted" />
          <div className="flex-1">
            <p className="text-sm font-medium text-th-ink">Private messages</p>
            <p className="text-xs text-th-muted">Message the office about anything just for you.</p>
          </div>
          <ChevronRight className="h-4 w-4 text-th-faint" />
        </Link>
      )}
    </div>
  );
}
