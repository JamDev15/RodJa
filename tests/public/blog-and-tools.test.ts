import { test } from "node:test";
import assert from "node:assert/strict";
import { allPosts, parsePost, publishedPosts } from "@/lib/blog";
import { TOOLS, moveInCost, proratedRent, submeterShare, unitRate } from "@/lib/tools";

test("every blog post has a valid header, its own date, and working internal links", async () => {
  const posts = await allPosts();
  assert.ok(posts.length > 0);
  assert.equal(new Set(posts.map((p) => p.date)).size, posts.length, "one post per date");
  const known = new Set([...TOOLS.map((t) => `/tools/${t.slug}`), ...posts.map((p) => `/blog/${p.slug}`), "/tools", "/blog", "/features", "/boarding-house-management", "/apartment-management", "/best-rental-management-apps-philippines", "/pricing", "/about", "/signup"]);
  for (const p of posts) {
    assert.match(p.slug, /^[a-z0-9-]+$/);
    assert.ok(p.description.length <= 170, `${p.slug}: description is ${p.description.length} characters`);
    assert.doesNotMatch(p.html, /<h1/, `${p.slug}: use ## for headings`);
    for (const [, href] of p.html.matchAll(/href="(\/[^"]*)"/g)) assert.ok(known.has(href), `${p.slug} links to ${href}`);
  }
});

test("a post appears at 8 AM Philippine time on its date, not before", async () => {
  const at = async (iso: string) => (await publishedPosts(new Date(iso))).map((p) => p.date);
  assert.ok(!(await at("2026-12-31T23:59:59Z")).includes("2027-01-01"));
  assert.ok((await at("2027-01-01T00:00:00Z")).includes("2027-01-01"));
  assert.deepEqual(await at("2026-12-24T00:00:00Z"), []);
});

test("a broken post header is reported by file name", () => {
  assert.throws(() => parsePost("oops", "---\ntitle: T\n---\nBody"), /oops\.md is missing/);
});

test("tools: submeter, prorated rent and move-in cost", () => {
  assert.equal(unitRate(4800, 400), 12);
  assert.equal(unitRate(4800, 0), null);
  assert.deepEqual(submeterShare(1250, 1370, 12), { usage: 120, amount: 1440 });
  assert.equal(submeterShare(100, 90, 12), null, "reading went backwards");
  assert.equal(submeterShare(NaN, 90, 12), null);
  assert.deepEqual(proratedRent(6000, "2027-01-16", "2027-01-31"), { days: 16, daysInMonth: 31, amount: 3096.77 });
  assert.equal(proratedRent(6000, "2028-02-01", "2028-02-29")?.amount, 6000, "leap year");
  assert.equal(proratedRent(6000, "2027-01-20", "2027-02-02"), null, "different months");
  assert.deepEqual(moveInCost(6000, 1, 2, 500), { advance: 6000, deposit: 12000, other: 500, total: 18500 });
});
