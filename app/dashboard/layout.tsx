import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { SectionTabs } from "@/components/dashboard/section-tabs";
import { Sidebar } from "@/components/dashboard/sidebar";
import { AssistantWidget } from "@/components/dashboard/assistant-widget";
import { getAccessState } from "@/lib/access";
import { createSignedToken } from "@/lib/tokens";
import { disabledFeatures } from "@/lib/features";
import { currentActor } from "@/lib/collections/actor";
import { officeUnreadCount } from "@/lib/operations/messages";
import { channelUnreadCount } from "@/lib/channels";
import { ownerAttention } from "@/lib/owner-notifications";
import { OnboardingTour } from "@/components/onboarding/onboarding-tour";
import { pendingOfficeTours } from "@/lib/onboarding/state";

// Private app area — keep it out of search results.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const user = session?.user as any;

  if (!session || !["LANDLORD", "STAFF"].includes(user?.role)) {
    redirect("/login");
  }

  // Expired trial or paused subscription → straight to the reactivation page.
  if (user.accountId) {
    const state = await getAccessState(user.accountId);
    if (state !== "ok") {
      redirect(`/renew?token=${createSignedToken("renew", user.accountId, 1)}&reason=${state}`);
    }
  }

  // Chat Assistant is a Pro-plan perk.
  let isPro = false;
  if (user.role === "LANDLORD" && user.accountId) {
    const account = await prisma.account.findUnique({ where: { id: user.accountId }, select: { plan: { select: { price: true } } } });
    isPro = (account?.plan.price ?? 0) > 0; // any paid plan
  }

  const off = await disabledFeatures(user.accountId);
  const badges: Record<string, number> = {};
  // Counts by tab (lib/nav.ts); a menu item shows its tabs added up: payments waiting for approval, new
  // repair requests, unread private messages and group chats.
  if (user.accountId) {
    const a = await ownerAttention(user.accountId);
    badges.payments = a.payments;
    badges.repairs = a.repairs;
    if (!off.has("operations")) badges.messages = await officeUnreadCount(user.accountId);
  }
  if (!off.has("channels")) badges.chats = await channelUnreadCount(await currentActor());
  // First sign-in tour (and the advanced billing tour); restartable from Settings.
  const tours = await pendingOfficeTours(user);

  return (
    <div className="flex h-dvh bg-th-canvas overflow-x-hidden">
      <Sidebar accountName={user?.accountName} off={[...off]} badges={badges} />
      <main className="flex-1 min-w-0 pt-appbar lg:pt-0 lg:ml-64 overflow-y-auto overflow-x-hidden">
        <div className="p-4 pb-[calc(6.75rem+env(safe-area-inset-bottom))] sm:p-6 sm:pb-[calc(6.75rem+env(safe-area-inset-bottom))] lg:p-8">
          <SectionTabs off={[...off]} badges={badges} />
          {children}
        </div>
      </main>
      {isPro && <AssistantWidget />}
      <OnboardingTour tours={tours} />
    </div>
  );
}
