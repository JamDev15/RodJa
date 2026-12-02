import { FeatureHelp } from "@/components/dashboard/feature-help";
import { SectionTabs, PAYMENT_TABS } from "@/components/dashboard/section-tabs";
import { requireFeature } from "@/lib/require-feature";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireFeature("collections");
  return (
    <>
      <FeatureHelp feature="collections" />
      <SectionTabs tabs={PAYMENT_TABS} active="/dashboard/collections" />
      {children}
    </>
  );
}
