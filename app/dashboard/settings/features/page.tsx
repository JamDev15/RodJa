import Link from "next/link";
import { auth } from "@/lib/auth";
import { disabledFeatures, featureInfo, isOptionalFeature, OPTIONAL_FEATURES, FEATURES } from "@/lib/features";
import { FeaturesForm } from "./features-form";

export default async function FeaturesPage({ searchParams }: { searchParams: Promise<{ off?: string }> }) {
  const sp = await searchParams;
  const session = await auth();
  const user = session?.user as any;
  const off = await disabledFeatures(user?.accountId);
  const canEdit = user?.role === "LANDLORD";
  const blocked = sp.off && isOptionalFeature(sp.off) && off.has(sp.off) ? featureInfo(sp.off) : null;

  const rows = OPTIONAL_FEATURES.map((f) => ({
    key: f.key, label: f.label, summary: f.summary, offNote: f.offNote, enabled: !off.has(f.key),
  }));
  const core = FEATURES.filter((f) => !f.optional).map((f) => f.label).join(", ");

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <Link href="/dashboard/settings" className="text-sm text-th-accent hover:underline">← Settings</Link>
        <h1 className="mt-1 text-2xl font-bold text-th-ink">Features</h1>
        <p className="mt-1 text-sm text-th-muted">
          Switch off what you don&apos;t use to keep your menu simple. Nothing is deleted. Turn a feature back on and everything is where you left it.
        </p>
      </div>
      {blocked && (
        <p className="rounded-xl border border-th-line bg-th-raised p-3 text-sm text-th-ink">
          {blocked.label} is switched off for your account.{canEdit ? " Turn it on below to use it." : " Ask the account owner to turn it on."}
        </p>
      )}
      {!canEdit && <p className="text-sm text-th-muted">Only the account owner can change these.</p>}
      <FeaturesForm rows={rows} canEdit={canEdit} />
      <p className="text-xs text-th-faint">Always on: {core}.</p>
    </div>
  );
}
