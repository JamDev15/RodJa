import { redirect } from "next/navigation";

// The electric bill moved to Collections › Electric bill; old links still work.
export default async function PropertyElectricityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/dashboard/collections/electric-bill?propertyId=${id}`);
}
