import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import { SITE_URL } from "@/lib/seo";
import { CHECKED_ON } from "@/lib/compare";
import { TOOLS } from "@/lib/tools";
import { publishTime, publishedPosts } from "@/lib/blog";

// Built per request (cached by the CDN) so new public listings show up
// without a redeploy and the build never depends on database access.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const pages: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/features`, changeFrequency: "monthly", priority: 0.9 },
    { url: `${SITE_URL}/pricing`, changeFrequency: "monthly", priority: 0.9 },
    { url: `${SITE_URL}/boarding-house-management`, changeFrequency: "monthly", priority: 0.9 },
    { url: `${SITE_URL}/apartment-management`, changeFrequency: "monthly", priority: 0.9 },
    { url: `${SITE_URL}/best-rental-management-apps-philippines`, lastModified: CHECKED_ON, changeFrequency: "monthly", priority: 0.9 },
    { url: `${SITE_URL}/tools`, changeFrequency: "monthly", priority: 0.8 },
    ...TOOLS.map((t) => ({ url: `${SITE_URL}/tools/${t.slug}`, changeFrequency: "yearly" as const, priority: 0.7 })),
    { url: `${SITE_URL}/blog`, changeFrequency: "weekly", priority: 0.8 },
    ...(await publishedPosts()).map((p) => ({ url: `${SITE_URL}/blog/${p.slug}`, lastModified: publishTime(p.date), priority: 0.7 })),
    { url: `${SITE_URL}/about`, changeFrequency: "yearly", priority: 0.5 },
    { url: `${SITE_URL}/signup`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE_URL}/listings`, lastModified: now, changeFrequency: "daily", priority: 0.7 },
    { url: `${SITE_URL}/login`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/tenant/login`, changeFrequency: "yearly", priority: 0.4 },
    { url: `${SITE_URL}/privacy`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE_URL}/delete-account`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
  ];

  try {
    const listings = await prisma.property.findMany({
      where: { isListed: true },
      select: { id: true, slug: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
      take: 5000,
    });
    for (const l of listings) {
      pages.push({ url: `${SITE_URL}/listings/${l.slug ?? l.id}`, lastModified: l.updatedAt, changeFrequency: "weekly", priority: 0.6 });
    }
  } catch (err) {
    console.error("sitemap: listings unavailable", err);
  }
  return pages;
}
