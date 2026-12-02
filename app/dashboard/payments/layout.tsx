import { FeatureHelp } from "@/components/dashboard/feature-help";
import { SectionTabs, PAYMENT_TABS } from "@/components/dashboard/section-tabs";

export default async function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <FeatureHelp feature="payments" />
      <SectionTabs tabs={PAYMENT_TABS} active="/dashboard/payments" />
      {children}
    </>
  );
}
