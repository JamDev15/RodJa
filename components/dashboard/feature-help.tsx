import { Info } from "lucide-react";
import { featureInfo, type FeatureKey } from "@/lib/features";

/** Collapsed "What is this?" explanation for a dashboard feature. No JS needed. */
export function FeatureHelp({ feature }: { feature: FeatureKey }) {
  const f = featureInfo(feature);
  return (
    <details className="group mb-4 rounded-xl border border-th-line bg-th-surface text-sm">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-th-muted hover:text-th-ink [&::-webkit-details-marker]:hidden">
        <Info className="h-4 w-4 shrink-0 text-th-accent" />
        <span className="font-medium">What is {f.label}?</span>
        <span className="ml-auto text-xs text-th-faint group-open:hidden">Show</span>
        <span className="ml-auto hidden text-xs text-th-faint group-open:inline">Hide</span>
      </summary>
      <div className="space-y-2 border-t border-th-line px-4 py-3 text-th-muted">
        {f.details.map((d) => (
          <p key={d}>{d}</p>
        ))}
        {f.optional && (
          <p className="text-xs text-th-faint">
            Don&apos;t need this? You can switch it off in{" "}
            <a href="/dashboard/settings/features" className="text-th-accent hover:underline">Settings › Features</a>.
          </p>
        )}
      </div>
    </details>
  );
}
