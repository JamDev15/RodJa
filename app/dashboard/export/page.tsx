import { redirect } from "next/navigation";
import { currentActor } from "@/lib/collections/actor";
import { DATASETS, DATASET_KEYS } from "@/lib/export/datasets";
import { prisma } from "@/lib/prisma";
import { ExportForm } from "./export-form";

export default async function ExportPage() {
  const actor = await currentActor();
  if (!actor || actor.kind !== "ADMIN") redirect("/login");
  const now = new Date(Date.now() + 8 * 3600_000);
  const thisMonth = now.toISOString().slice(0, 7);
  const account = await prisma.account.findUnique({ where: { id: actor.accountId }, select: { createdAt: true } });
  const firstYear = Math.min(now.getUTCFullYear(), (account?.createdAt ?? now).getUTCFullYear() - 1);
  const years: string[] = [];
  for (let y = now.getUTCFullYear(); y >= firstYear; y--) years.push(String(y));

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-th-ink">Export data</h1>
        <p className="text-sm text-th-muted">Download your records as Excel or CSV, for one month, one year or all time.</p>
      </div>
      <ExportForm datasets={DATASET_KEYS.map((k) => ({ key: k, ...DATASETS[k] }))} thisMonth={thisMonth} years={years} />
    </div>
  );
}
