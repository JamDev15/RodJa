import Link from "next/link";
import { ToggleRight } from "lucide-react";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SettingsForm } from "./settings-form";
import { ChangePasswordForm } from "@/components/dashboard/change-password-form";

export default async function SettingsPage() {
  const session = await auth();
  const user = session?.user as any;
  const accountId = user?.accountId;

  const account = await prisma.account.findUnique({ where: { id: accountId } });

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-th-ink">Account Settings</h1>
        <p className="text-th-muted text-sm mt-1">Manage your account and payment details</p>
      </div>
      <Link
        href="/dashboard/settings/features"
        className="flex items-center gap-3 rounded-xl border border-th-line bg-th-surface p-4 hover:bg-th-raised"
      >
        <ToggleRight className="h-5 w-5 shrink-0 text-th-accent" />
        <span className="min-w-0">
          <span className="block font-medium text-th-ink">Features</span>
          <span className="block text-sm text-th-muted">Switch menu items like Workflows or Listings on or off</span>
        </span>
      </Link>
      <SettingsForm account={account} />
      {user?.role === "LANDLORD" && <ChangePasswordForm />}
    </div>
  );
}
