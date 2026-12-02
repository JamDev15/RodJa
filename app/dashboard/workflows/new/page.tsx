import { OWNER_WORKFLOW_TEMPLATES } from "@/lib/owner-workflow-meta";
import { WorkflowBuilder } from "@/components/workflows/workflow-builder";
import { BackLink } from "@/components/back-link";

export default async function NewOwnerWorkflowPage({ searchParams }: { searchParams: Promise<{ template?: string }> }) {
  const { template } = await searchParams;
  const t = OWNER_WORKFLOW_TEMPLATES.find((x) => x.key === template);

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex items-center gap-3">
        <BackLink href="/dashboard/workflows" />
        <h1 className="text-2xl font-bold text-th-ink">{t ? t.name : "New workflow"}</h1>
      </div>
      <WorkflowBuilder
        key={template ?? "blank"}
        kind="owner"
        initial={{
          name: t?.name ?? "",
          description: t?.description ?? "",
          isActive: true,
          trigger: t?.trigger ?? "before_due",
          triggerParam: String(t ? t.offsetDays : 3),
          stopFlag: true,
          steps: t
            ? (structuredClone(t.steps) as unknown as Record<string, unknown>[])
            : [{ type: "sms", body: "Hi {{first_name}}, your rent of {{amount_due}} is due on {{due_date}}." }],
        }}
      />
    </div>
  );
}
