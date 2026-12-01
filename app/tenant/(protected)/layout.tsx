import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { TenantNav } from "@/components/tenant/tenant-nav";
import { prisma } from "@/lib/prisma";
import { currentActor } from "@/lib/collections/actor";
import { channelUnreadCount, tenantHasChannels } from "@/lib/channels";
import { disabledFeatures } from "@/lib/features";

// Private app area — keep it out of search results.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function TenantProtectedLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const user = session?.user as any;

  if (!session || user?.role !== "TENANT") {
    redirect("/tenant/login");
  }

  const billing = await prisma.billingProfile.findFirst({
    where: { enabled: true, property: { units: { some: { tenants: { some: { id: user.tenantId } } } } } },
    select: { id: true },
  });

  // "Chat" shows once the tenant is in a channel (and the owner hasn't switched Channels off).
  const channelsOn = !(await disabledFeatures(user.accountId)).has("channels");
  const chatEnabled = channelsOn && (await tenantHasChannels(user.tenantId));
  const chatUnread = chatEnabled ? await channelUnreadCount(await currentActor()) : 0;

  return (
    <div className="min-h-screen bg-th-canvas">
      <TenantNav tenantName={user?.name} billingEnabled={!!billing} chatEnabled={chatEnabled} chatUnread={chatUnread} />
      <main className="max-w-lg mx-auto px-4 pt-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
        {children}
      </main>
    </div>
  );
}
