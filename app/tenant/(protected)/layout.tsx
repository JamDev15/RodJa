import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { TenantNav } from "@/components/tenant/tenant-nav";
import { prisma } from "@/lib/prisma";
import { currentActor } from "@/lib/collections/actor";
import { channelUnreadCount } from "@/lib/channels";
import { disabledFeatures } from "@/lib/features";
import { OnboardingTour } from "@/components/onboarding/onboarding-tour";
import { pendingTenantTours } from "@/lib/onboarding/state";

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

  // "Chat" is always there while Channels is on: group chats once they're
  // added to one, and private messages to the office.
  const chatEnabled = !(await disabledFeatures(user.accountId)).has("channels");
  const chatUnread = chatEnabled ? await channelUnreadCount(await currentActor()) : 0;
  const tours = await pendingTenantTours(user, { billingEnabled: !!billing, chatEnabled });

  return (
    <div className="min-h-screen bg-th-canvas">
      <TenantNav tenantName={user?.name} billingEnabled={!!billing} chatEnabled={chatEnabled} chatUnread={chatUnread} />
      <main className="max-w-lg mx-auto px-4 pt-6 pb-[calc(6.75rem+env(safe-area-inset-bottom))]">
        {children}
      </main>
      <OnboardingTour tours={tours} placement="tenant" />
    </div>
  );
}
