import Link from "next/link";
import { ArrowRight } from "lucide-react";

interface Step {
  label: string;
  description: string;
  href: string;
  done: boolean;
}

/** First-setup checklist. The next step is spelled out; finished ones are only counted. */
export function GettingStarted({ steps }: { steps: Step[] }) {
  const doneCount = steps.filter((s) => s.done).length;
  if (doneCount === steps.length) return null;
  const next = steps.findIndex((s) => !s.done);

  return (
    <section className="rounded-xl border border-th-line bg-th-surface p-5" aria-labelledby="setup-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="setup-title" className="text-lg font-semibold text-th-ink">Set up your rentals</h2>
        <p className="text-sm text-th-muted">{doneCount} of {steps.length} done</p>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-th-raised" aria-hidden>
        <div className="h-full rounded-full bg-th-paid" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <ol className="mt-4 space-y-1">
        {steps.map((step, i) =>
          step.done ? null : i === next ? (
            <li key={step.label} className="flex flex-col gap-3 rounded-lg bg-th-brand-soft p-4 sm:flex-row sm:items-center">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-th-brand text-sm font-semibold text-th-on-brand">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-th-ink">{step.label}</p>
                <p className="text-sm text-th-muted">{step.description}</p>
              </div>
              <Link href={step.href} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-th-brand px-4 text-sm font-medium text-th-on-brand hover:bg-th-brand-hover">
                Do this now <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </li>
          ) : (
            <li key={step.label}>
              <Link href={step.href} className="flex min-h-11 items-center gap-3 rounded-lg px-4 text-sm hover:bg-th-raised">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-th-raised text-sm text-th-muted">
                  {i + 1}
                </span>
                <span className="text-th-ink">{step.label}</span>
              </Link>
            </li>
          ),
        )}
      </ol>
    </section>
  );
}
