import { FeatureHelp } from "@/components/dashboard/feature-help";
import { SectionTabs, AUTOMATION_TABS } from "@/components/dashboard/section-tabs";
import { requireFeature } from "@/lib/require-feature";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireFeature("workflows");
  return (
    <>
      <FeatureHelp feature="workflows" />
      <SectionTabs tabs={AUTOMATION_TABS} active="/dashboard/workflows" />
      {children}
    </>
  );
}
