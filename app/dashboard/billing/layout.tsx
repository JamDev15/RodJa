import { FeatureHelp } from "@/components/dashboard/feature-help";
import { BackLink } from "@/components/back-link";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <FeatureHelp feature="billing" />
      <BackLink href="/dashboard/settings" label="Back to Settings" />
      {children}
    </>
  );
}
