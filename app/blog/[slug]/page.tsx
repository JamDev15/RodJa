import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { SiteHeader } from "@/components/public/site-header";
import { SiteFooter } from "@/components/public/site-footer";
import { longPostDate, publishTime, publishedPosts } from "@/lib/blog";
import { SITE_NAME, SITE_URL, jsonLdString } from "@/lib/seo";

export const revalidate = 3600; // a scheduled post's page opens within the hour

type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  return (await publishedPosts()).map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = (await publishedPosts()).find((p) => p.slug === slug);
  if (!post) return { title: "Post not found", robots: { index: false } };
  const url = `/blog/${slug}`;
  return {
    title: post.title, description: post.description, alternates: { canonical: url },
    openGraph: { type: "article", url, title: post.title, description: post.description, publishedTime: publishTime(post.date).toISOString() },
  };
}

const PROSE = "text-[17px] leading-[1.75] text-th-ink [&_a]:text-th-accent [&_a]:underline [&_a]:underline-offset-4 [&_h2]:font-serif [&_h2]:tracking-[-0.02em] [&_h2]:mb-3 [&_h2]:mt-12 [&_h2]:text-[28px] [&_h2]:leading-[1.2] [&_h3]:mb-2 [&_h3]:mt-8 [&_h3]:text-[18px] [&_h3]:font-semibold [&_p]:my-5 [&_ul]:my-5 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-6 [&_ol]:my-5 [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-6 [&_blockquote]:my-5 [&_blockquote]:rounded-xl [&_blockquote]:bg-th-tint [&_blockquote]:px-5 [&_blockquote]:py-1 [&_table]:my-6 [&_table]:block [&_table]:overflow-x-auto [&_table]:text-[15px] [&_th]:border-b [&_th]:border-th-line [&_th]:py-2 [&_th]:pr-6 [&_th]:text-left [&_td]:border-b [&_td]:border-th-line [&_td]:py-2 [&_td]:pr-6";

export default async function BlogPostPage({ params }: Props) {
  const { slug } = await params;
  const posts = await publishedPosts();
  const post = posts.find((p) => p.slug === slug);
  if (!post) notFound();
  const more = posts.filter((p) => p.slug !== slug).slice(0, 3);
  const ld = {
    "@context": "https://schema.org", "@type": "BlogPosting", headline: post.title, description: post.description, inLanguage: "en-PH",
    datePublished: publishTime(post.date).toISOString(), mainEntityOfPage: `${SITE_URL}/blog/${slug}`,
    author: { "@type": "Organization", name: SITE_NAME, url: SITE_URL }, publisher: { "@id": `${SITE_URL}/#organization` },
  };
  return (
    <div className="th-public min-h-screen antialiased">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(ld) }} />
      <SiteHeader />
      <main className="mx-auto max-w-[720px] px-4 py-12 sm:px-6 sm:py-16">
        <Link href="/blog" className="inline-flex items-center gap-1.5 text-[14px] text-th-muted hover:text-th-ink"><ArrowLeft className="h-4 w-4" />All posts</Link>
        <article>
          <h1 className="th-display mt-6 text-[38px] leading-[1.08] text-th-ink sm:text-[52px]">{post.title}</h1>
          <p className="mt-4 text-[14px] text-th-muted"><time dateTime={post.date}>{longPostDate(post.date)}</time>, {post.minutes} min read</p>
          {/* Our own Markdown files from the repo, never user input. */}
          <div className={`mt-8 ${PROSE}`} dangerouslySetInnerHTML={{ __html: post.html }} />
        </article>
        <aside className="mt-14 rounded-3xl border border-th-line bg-th-tint p-7">
          <h2 className="th-display text-[26px] text-th-ink">Keep rent, bills and receipts in one place</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-th-muted">TenantHub sends the reminders and records every payment. Free for 3 days, no card needed.</p>
          <Link href="/signup" className="mt-5 inline-flex items-center gap-2 rounded-full bg-th-brand px-5 py-2.5 text-[14px] font-semibold text-th-on-brand hover:bg-th-brand-hover">Start your free trial <ArrowUpRight className="h-4 w-4" /></Link>
        </aside>
        {more.length > 0 && (
          <nav className="mt-14" aria-label="More posts">
            <h2 className="text-[15px] font-semibold text-th-ink">Read next</h2>
            <ul className="mt-3 divide-y divide-th-line border-y border-th-line">
              {more.map((p) => <li key={p.slug}><Link href={`/blog/${p.slug}`} className="block py-4 text-[17px] text-th-ink hover:text-th-accent">{p.title}</Link></li>)}
            </ul>
          </nav>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
