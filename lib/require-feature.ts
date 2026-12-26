import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { disabledFeatures, type FeatureKey } from "@/lib/features";

/** Server-side guard for a feature's pages: sends the owner to Settings › Features if it's off. */
export async function requireFeature(feature: FeatureKey): Promise<void> {
  const session = await auth();
  const accountId = (session?.user as any)?.accountId as string | undefined;
  const off = await disabledFeatures(accountId);
  if (off.has(feature)) redirect(`/dashboard/settings/features?off=${feature}`);
}

/** Hide statement setup and overview from accounts without the admin entitlement. */
export async function requireStatementBilling(): Promise<void> {
  const session = await auth();
  const accountId = (session?.user as any)?.accountId;
  if (!accountId || (await disabledFeatures(accountId)).has("statement-billing")) redirect("/dashboard/unpaid");
}
