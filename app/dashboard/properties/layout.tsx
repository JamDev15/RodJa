import { FeatureHelp } from "@/components/dashboard/feature-help";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <FeatureHelp feature="properties" />
      {children}
    </>
  );
}
