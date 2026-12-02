import { FeatureHelp } from "@/components/dashboard/feature-help";
import { BackLink } from "@/components/back-link";
import { requireFeature } from "@/lib/require-feature";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireFeature("reminders");
  return (
    <>
      <FeatureHelp feature="reminders" />
      <BackLink href="/dashboard/settings" label="Back to Settings" />
      {children}
    </>
  );
}
