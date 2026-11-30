import { FeatureHelp } from "@/components/dashboard/feature-help";
import { requireFeature } from "@/lib/require-feature";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireFeature("contracts");
  return (
    <>
      <FeatureHelp feature="contracts" />
      {children}
    </>
  );
}
