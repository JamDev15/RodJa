import type { Metadata } from "next";
import Link from "next/link";
import { PageShell } from "@/components/public/page-shell";
import { longPostDate, publishedPosts } from "@/lib/blog";

export const revalidate = 3600; // scheduled posts appear within the hour

export const metadata: Metadata = {
  title: "Blog for Philippine landlords",
  description: "Practical guides for landlords in the Philippines: collecting rent, reminders, deposits, submeters, leases and rent increases. A new one every week.",
  alternates: { canonical: "/blog" },
  openGraph: { url: "/blog" },
};

export default async function BlogPage() {
  const posts = await publishedPosts();
  return (
    <PageShell eyebrow="Blog" title={<>Notes for <em>landlords.</em></>} intro="Short, practical guides on collecting rent, handling bills and keeping good tenants. A new one every week.">
      <section className="px-4 pb-20 sm:px-6">
        <ul className="mx-auto max-w-6xl divide-y divide-th-line border-y border-th-line">
          {posts.map((p) => (
            <li key={p.slug}>
              <Link href={`/blog/${p.slug}`} className="group grid grid-cols-1 gap-3 py-8 md:grid-cols-[220px_1fr] md:gap-10">
                <p className="text-[14px] text-th-muted">{longPostDate(p.date)}<span className="block text-th-faint">{p.category}, {p.minutes} min read</span></p>
                <div>
                  <h2 className="th-display text-[28px] leading-[1.15] text-th-ink group-hover:text-th-accent sm:text-[32px]">{p.title}</h2>
                  <p className="mt-2 max-w-2xl text-[16px] leading-relaxed text-th-muted">{p.description}</p>
                </div>
              </Link>
            </li>
          ))}
          {posts.length === 0 && <li className="py-10 text-[16px] text-th-muted">The first post is on its way.</li>}
        </ul>
      </section>
    </PageShell>
  );
}
