import { notFound, redirect } from "next/navigation";
import { RequestDetail } from "@/components/operations/request-detail";
import { currentActor } from "@/lib/collections/actor";
import { BillingError } from "@/lib/collections/errors";
import { requestDetail } from "@/lib/operations/maintenance";
import { BackLink } from "@/components/back-link";

export default async function WorkOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await currentActor();
  if (!actor || actor.kind !== "CARETAKER") redirect(actor ? `/dashboard/operations/maintenance/${id}` : "/login");
  const d = await requestDetail(actor, id).catch((e) => {
    if (e instanceof BillingError) notFound();
    throw e;
  });
  return (
    <div className="space-y-4">
      <BackLink href="/caretaker/work-orders" label="Back to Work orders" always />
      <RequestDetail d={d} apiBase={`/api/caretaker/maintenance/${d.request.id}`} viewer="CARETAKER" />
    </div>
  );
}
