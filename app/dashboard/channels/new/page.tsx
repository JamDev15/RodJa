import { redirect } from "next/navigation";
import { currentActor } from "@/lib/collections/actor";
import { channelTenantOptions } from "@/lib/channel-tenants";
import { NewChannelForm } from "@/components/channels/channel-form";
import { BackLink } from "@/components/back-link";

export default async function NewChannelPage() {
  const actor = await currentActor();
  if (!actor || actor.kind !== "ADMIN") redirect("/login");
  const tenants = await channelTenantOptions(actor.accountId);
  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex items-center gap-3">
        <BackLink href="/dashboard/channels" />
        <div>
          <h1 className="text-2xl font-bold text-th-ink">New group chat</h1>
          <p className="text-sm text-th-muted">A group chat for some or all of your tenants.</p>
        </div>
      </div>
      <NewChannelForm tenants={tenants} />
    </div>
  );
}
