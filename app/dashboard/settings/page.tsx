import Link from "next/link";
import { CreditCard, History, MessageSquareText, QrCode, ToggleRight, type LucideIcon } from "lucide-react";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { disabledFeatures, type FeatureKey } from "@/lib/features";
import { SettingsForm } from "./settings-form";
import { AutoReceiptToggle } from "@/components/dashboard/auto-receipt-toggle";
import { ChangePasswordForm } from "@/components/dashboard/change-password-form";
import { HIDE_IN_APP } from "@/lib/android-app";
import { TextSizeToggle } from "@/components/public/text-size-toggle";
import { RestartTourButton } from "@/components/onboarding/restart-tour-button";

interface Tile {
  href: string;
  title: string;
  text: string;
  icon: LucideIcon;
  feature?: FeatureKey;
  /** Hidden inside the Google Play app (see lib/android-app.ts). */
  hideInApp?: boolean;
}

const TILES: Tile[] = [
  { href: "/dashboard/billing", title: "Billing & plan", text: "Your TenantHub plan, renewals and receipts", icon: CreditCard, hideInApp: true },
  { href: "/dashboard/settings/payment-methods", title: "Payment methods", text: "GCash, Maya and bank QR codes tenants pay to", icon: QrCode },
  { href: "/dashboard/messages", title: "Message history", text: "Every email, SMS and notice sent to tenants and you", icon: MessageSquareText, feature: "messages" },
  { href: "/dashboard/settings/activity", title: "Activity history", text: "Who added, changed or removed what; download it", icon: History },
  { href: "/dashboard/settings/features", title: "Features", text: "Switch menu items like Listings or Group chats on or off", icon: ToggleRight },
];

export default async function SettingsPage() {
  const session = await auth();
  const user = session?.user as { accountId?: string; role?: string } | undefined;
  const accountId = user?.accountId;

  const [account, off] = await Promise.all([prisma.account.findUnique({ where: { id: accountId } }), disabledFeatures(accountId)]);
  const tiles = TILES.filter((t) => !t.feature || !off.has(t.feature));

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-th-ink">Settings</h1>
        <p className="text-th-muted text-sm mt-1">Your account, plan, payments and history in one place</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {tiles.map(({ href, title, text, icon: Icon, hideInApp }) => (
          <Link key={href} href={href} className={`flex items-start gap-3 rounded-xl border border-th-line bg-th-surface p-4 hover:bg-th-raised ${hideInApp ? HIDE_IN_APP : ""}`}>
            <Icon className="mt-0.5 h-5 w-5 shrink-0 text-th-brand" />
            <span className="min-w-0">
              <span className="block font-medium text-th-ink">{title}</span>
              <span className="block text-sm text-th-muted">{text}</span>
            </span>
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-th-line bg-th-surface p-4">
        <div className="min-w-0">
          <h2 className="font-medium text-th-ink">Text size</h2>
          <p className="mt-1 text-sm text-th-muted">Make the words and buttons bigger on this device.</p>
        </div>
        <TextSizeToggle label />
      </div>

      <div className="rounded-xl border border-th-line bg-th-surface p-4">
        <h2 className="font-medium text-th-ink">Onboarding tour</h2>
        <p className="mt-1 text-sm text-th-muted">A step-by-step walk through each part of the app and how to use it. Open it again any time.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <RestartTourButton tour="owner" label="Restart the app tour" />
          {account?.advancedBilling && <RestartTourButton tour="advanced-billing" label="Restart the advanced billing tour" />}
        </div>
      </div>

      <AutoReceiptToggle initial={account?.autoSendReceipts ?? true} initialOwnerCopies={account?.emailOwnerCopies ?? true} initialPaidAfterUse={account?.rentPaidAfterUse ?? false} />
      <p className="text-sm text-th-muted">
        Rent, electricity and water reminders are set up in{" "}
        <Link href="/dashboard/automations" className="text-th-accent hover:underline">Reminders</Link>.
      </p>

      <SettingsForm account={account} />
      {user?.role === "LANDLORD" && <ChangePasswordForm />}
    </div>
  );
}
