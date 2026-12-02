import { FeatureHelp } from "@/components/dashboard/feature-help";
import { SectionTabs, AUTOMATION_TABS } from "@/components/dashboard/section-tabs";
import { requireFeature } from "@/lib/require-feature";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireFeature("automations");
  return (
    <>
      <FeatureHelp feature="automations" />
      <SectionTabs tabs={AUTOMATION_TABS} active="/dashboard/automations" />
      {children}
    </>
  );
}
