// Blog posts are Markdown files in content/blog, named <slug>.md. A post stays
// hidden until 8:00 AM Philippine time on its "date", then appears by itself
// (pages refresh hourly), so posts can be written and merged weeks ahead.

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { marked } from "marked";

const DIR = path.join(process.cwd(), "content", "blog");

export interface PostMeta {
  slug: string;
  title: string;
  /** Shown in lists and search results; aim for under 160 characters. */
  description: string;
  /** YYYY-MM-DD. */
  date: string;
  category: string;
  minutes: number;
}
export interface Post extends PostMeta { html: string }

export const publishTime = (date: string) => new Date(`${date}T08:00:00+08:00`);
export const longPostDate = (date: string) => new Intl.DateTimeFormat("en-PH", { dateStyle: "long", timeZone: "Asia/Manila" }).format(publishTime(date));

export function parsePost(slug: string, source: string): Post {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(source);
  if (!m) throw new Error(`content/blog/${slug}.md needs a --- header`);
  const head = Object.fromEntries(m[1].split(/\r?\n/).filter(Boolean).map((l) => {
    const i = l.indexOf(":");
    return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
  }));
  for (const k of ["title", "description", "date", "category"]) if (!head[k]) throw new Error(`content/blog/${slug}.md is missing "${k}"`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(head.date) || Number.isNaN(publishTime(head.date).getTime())) throw new Error(`content/blog/${slug}.md has a bad date`);
  return {
    slug, title: head.title, description: head.description, date: head.date, category: head.category,
    minutes: Math.max(1, Math.round(m[2].split(/\s+/).length / 200)),
    html: marked.parse(m[2], { async: false }),
  };
}

/** Every post, scheduled ones too, newest first. */
export async function allPosts(): Promise<Post[]> {
  const files = (await readdir(DIR)).filter((f) => f.endsWith(".md"));
  const posts = await Promise.all(files.map(async (f) => parsePost(f.slice(0, -3), await readFile(path.join(DIR, f), "utf8"))));
  return posts.sort((a, b) => b.date.localeCompare(a.date));
}
export async function publishedPosts(now: Date = new Date()): Promise<Post[]> {
  return (await allPosts()).filter((p) => publishTime(p.date) <= now);
}
