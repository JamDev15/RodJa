import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { SiteHeader } from "./site-header";
import { SiteFooter } from "./site-footer";

/** Frame for the public marketing pages: header, one heading, content, sign-up panel, footer. */
export function PageShell({ eyebrow, title, intro, children, cta = true }: { eyebrow: string; title: ReactNode; intro: ReactNode; children: ReactNode; cta?: boolean }) {
  return (
    <div className="th-public min-h-screen overflow-x-hidden antialiased">
      <SiteHeader />
      <main>
        <header className="px-4 pb-12 pt-14 sm:px-6 sm:pt-20">
          <div className="mx-auto max-w-6xl">
            <p className="th-eyebrow">{eyebrow}</p>
            <h1 className="th-display mt-4 max-w-3xl text-[40px] leading-[1.05] text-th-ink sm:text-[60px]">{title}</h1>
            <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-th-muted">{intro}</p>
          </div>
        </header>
        {children}
        {cta && (
          <section className="px-4 pb-20 sm:px-6">
            <div className="mx-auto flex max-w-6xl flex-col gap-7 rounded-[28px] bg-th-band px-7 py-12 text-th-band-ink sm:px-12 md:flex-row md:items-center md:justify-between">
              <div>
                <h2 className="th-display text-[34px] leading-[1.05] sm:text-[44px]">Let the reminders <em className="!text-th-band-muted">send themselves.</em></h2>
                <p className="mt-3 text-[15px] text-th-band-muted">Free for 3 days. No card or GCash needed to start.</p>
              </div>
              <Link href="/signup" className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-th-band-ink px-6 py-3 text-[15px] font-semibold text-th-band transition-opacity hover:opacity-90">
                Start your free trial <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>
          </section>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
