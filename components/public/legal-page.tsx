import { SiteHeader } from "@/components/public/site-header";
import { SiteFooter } from "@/components/public/site-footer";

/** Shared layout for the public Privacy Policy and Delete-account pages. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-th-page">
      <SiteHeader minimal />
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <h1 className="th-display text-4xl text-th-ink">{title}</h1>
        <p className="mt-2 text-sm text-th-faint">Last updated {updated}</p>
        <div className="legal mt-8 space-y-5 text-[15px] leading-relaxed text-th-muted [&_a]:text-th-accent [&_a]:underline [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-th-ink [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-th-ink">
          {children}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

export const SUPPORT_EMAIL = "support@tenant-hub.app";
