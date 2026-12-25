import { Info } from "lucide-react";
import { featureInfo, type FeatureKey } from "@/lib/features";

/** Small "About this page" link that opens a short explanation. No JS needed. */
export function FeatureHelp({ feature }: { feature: FeatureKey }) {
  const f = featureInfo(feature);
  return (
    <details className="group mb-3 max-w-2xl text-sm">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-md py-1 text-xs text-th-muted hover:text-th-ink [&::-webkit-details-marker]:hidden">
        <Info className="h-3.5 w-3.5 shrink-0 text-th-accent" aria-hidden />
        <span className="group-open:hidden">About {f.label}</span>
        <span className="hidden group-open:inline">Hide</span>
      </summary>
      <div className="mt-1 space-y-2 rounded-xl border border-th-line bg-th-surface px-4 py-3 text-th-muted">
        {f.details.map((d) => (
          <p key={d}>{d}</p>
        ))}
        {f.optional && (
          <p className="text-xs">
            Don&apos;t need this? You can switch it off in{" "}
            <a href="/dashboard/settings/features" className="text-th-accent hover:underline">Settings › Features</a>.
          </p>
        )}
      </div>
    </details>
  );
}
