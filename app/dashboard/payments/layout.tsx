import { FeatureHelp } from "@/components/dashboard/feature-help";

export default async function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <FeatureHelp feature="payments" />
      {children}
    </>
  );
}
