import { FeatureHelp } from "@/components/dashboard/feature-help";
import { BackLink } from "@/components/back-link";
import { HIDE_IN_APP, ONLY_IN_APP } from "@/lib/android-app";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <BackLink href="/dashboard/settings" label="Back to Settings" />
      {/* The TenantHub plan can't be bought inside the Google Play app (see lib/android-app.ts). */}
      <div className={ONLY_IN_APP}>
        <div className="max-w-3xl rounded-xl border border-th-line bg-th-surface p-5 text-sm text-th-muted">
          <h1 className="mb-1 text-lg font-semibold text-th-ink">Billing & plan</h1>
          Plan and billing details aren&apos;t available in the Android app.
        </div>
      </div>
      <div className={HIDE_IN_APP}>
        <FeatureHelp feature="billing" />
        {children}
      </div>
    </>
  );
}
