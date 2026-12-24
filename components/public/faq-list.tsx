import { HIDE_IN_APP } from "@/lib/android-app";
import type { FaqItem } from "@/lib/seo";

export function FaqList({ items }: { items: FaqItem[] }) {
  return (
    <div className="divide-y divide-th-line border-y border-th-line">
      {items.map((f) => (
        <details key={f.q} className={`group py-5 ${/₱|subscribe/i.test(f.a) ? HIDE_IN_APP : ""}`}>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-6 [&::-webkit-details-marker]:hidden">
            <h3 className="text-[15px] font-semibold text-th-ink">{f.q}</h3>
            <span aria-hidden className="relative h-3.5 w-3.5 shrink-0 text-th-muted">
              <span className="absolute left-0 top-1/2 h-[1.5px] w-3.5 -translate-y-1/2 bg-current" />
              <span className="absolute left-1/2 top-0 h-3.5 w-[1.5px] -translate-x-1/2 bg-current transition-transform group-open:scale-y-0" />
            </span>
          </summary>
          <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-th-muted">{f.a}</p>
        </details>
      ))}
    </div>
  );
}
