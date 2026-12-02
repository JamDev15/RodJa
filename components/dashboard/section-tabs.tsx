import Link from "next/link";
import { auth } from "@/lib/auth";
import { disabledFeatures, type FeatureKey } from "@/lib/features";

export interface SectionTab {
  href: string;
  label: string;
  hint: string;
  /** Hidden when this feature is switched off. */
  feature?: FeatureKey;
}

/**
 * Two related pages under one menu item (e.g. Payments + Collections),
 * shown as a switch at the top. Tabs for switched-off features are hidden;
 * with only one left, nothing is shown.
 */
export async function SectionTabs({ tabs, active }: { tabs: SectionTab[]; active: string }) {
  const session = await auth();
  const off = await disabledFeatures((session?.user as { accountId?: string } | undefined)?.accountId);
  const shown = tabs.filter((t) => !t.feature || !off.has(t.feature));
  if (shown.length < 2) return null;
  return (
    <nav className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-th-line bg-th-surface p-1 sm:inline-grid sm:w-auto sm:min-w-[26rem]" aria-label="Section">
      {shown.map((t) => {
        const on = t.href === active;
        return (
          <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined}
            className={`rounded-lg px-3 py-2 text-center ${on ? "bg-th-brand text-th-on-brand" : "text-th-muted hover:bg-th-raised hover:text-th-ink"}`}>
            <span className="block text-sm font-medium">{t.label}</span>
            <span className={`block text-[11px] ${on ? "opacity-80" : "text-th-faint"}`}>{t.hint}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export const PAYMENT_TABS: SectionTab[] = [
  { href: "/dashboard/payments", label: "Monthly payments", hint: "Rent paid each month, proofs, receipts" },
  { href: "/dashboard/collections", label: "Statements & billing", hint: "1st/16th statements, water, electric", feature: "collections" },
];

export const AUTOMATION_TABS: SectionTab[] = [
  { href: "/dashboard/automations", label: "Single messages", hint: "One message on a schedule", feature: "automations" },
  { href: "/dashboard/workflows", label: "Multi-step follow-ups", hint: "Several steps with waits", feature: "workflows" },
  { href: "/dashboard/reminders", label: "Built-in reminders", hint: "Ready-made reminders, statements, receipts", feature: "reminders" },
];
