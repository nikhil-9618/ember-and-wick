import type { Metadata } from "next";
import Link from "next/link";
import { messageFrom, requireCapabilityPage } from "@/lib/admin-guard";
import { listBlogPosts } from "@/lib/services/cms";
import { createBlogPostAction, deleteBlogPostAction, updateBlogPostAction } from "./actions";

export const metadata: Metadata = { title: "Insights (Blog)", robots: { index: false, follow: false } };

function BlogFields({
  post,
}: {
  post?: { slug: string; title: string; excerpt: string; body: string; coverImageUrl: string | null; author: string; category: string | null; status: string };
}) {
  return (
    <>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="eyebrow">Title</span>
          <input name="title" defaultValue={post?.title ?? ""} required minLength={4} maxLength={160} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Link (slug)</span>
          <input name="slug" defaultValue={post?.slug ?? ""} required placeholder="candle-care-in-monsoon" pattern="[a-z0-9]+(?:-[a-z0-9]+)*" className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="block">
          <span className="eyebrow">Author</span>
          <input name="author" defaultValue={post?.author ?? ""} placeholder="Ember & Wick" maxLength={80} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Category (optional)</span>
          <input name="category" defaultValue={post?.category ?? ""} placeholder="Candle care" maxLength={60} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Status</span>
          <select name="status" defaultValue={post?.status ?? "draft"} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm">
            <option value="draft">Draft (hidden)</option>
            <option value="published">Published (live)</option>
          </select>
        </label>
      </div>
      <label className="block">
        <span className="eyebrow">Cover image link (optional)</span>
        <input name="coverImageUrl" defaultValue={post?.coverImageUrl ?? ""} placeholder="/api/v1/media/med_... or https://..." maxLength={500} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
      </label>
      <label className="block">
        <span className="eyebrow">Short excerpt (shown on the Insights list)</span>
        <textarea name="excerpt" defaultValue={post?.excerpt ?? ""} rows={2} maxLength={400} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
      </label>
      <label className="block">
        <span className="eyebrow">Article text</span>
        <textarea
          name="body"
          defaultValue={post?.body ?? ""}
          required
          minLength={30}
          rows={10}
          placeholder={"Blank lines start a new paragraph.\n## Heading\n- List item"}
          className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 font-mono text-xs"
        />
        <span className="mt-1 block text-xs text-ink-soft">Blank lines start a new paragraph. Start a line with ## for a heading, or - for a list item. HTML is never run.</span>
      </label>
    </>
  );
}

export default async function AdminBlogPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requireCapabilityPage("cms", "read");
  const flash = messageFrom(await searchParams);
  const posts = await listBlogPosts(true);
  const published = posts.filter((post) => post.status === "published").length;

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-2xl">Insights (Blog)</h1>
          <p className="mt-1 text-sm text-ink-soft">
            Published articles appear on <Link href="/blog" className="text-clay hover:underline">/blog</Link>. Drafts stay hidden.
          </p>
        </div>
        <p className="text-xs text-ink-soft">{published} published · {posts.length - published} draft</p>
      </div>

      {flash.notice ? <p className="mt-4 border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage">{flash.notice}</p> : null}
      {flash.error ? <p className="mt-4 border border-clay/40 bg-clay/10 px-3 py-2 text-sm text-clay-dark">{flash.error}</p> : null}

      <form action={createBlogPostAction} className="mt-6 grid gap-3 border border-line p-4">
        <h2 className="text-lg">New article</h2>
        <BlogFields />
        <div>
          <button type="submit" className="bg-ink px-4 py-2 text-sm text-ivory hover:bg-clay-dark">Add article</button>
        </div>
      </form>

      {posts.length === 0 ? (
        <p className="mt-6 border border-line bg-sand/30 p-6 text-sm text-ink-soft">No articles yet. Add the first one above.</p>
      ) : (
        <ul className="mt-8 space-y-5">
          {posts.map((post) => (
            <li key={post.id} className="border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">{post.title}</p>
                  <p className="text-xs text-ink-soft">
                    /blog/{post.slug} ·{" "}
                    {post.status === "published"
                      ? `Live${post.publishedAt ? ` since ${new Date(post.publishedAt).toLocaleDateString("en-IN", { dateStyle: "medium" })}` : ""}`
                      : "Draft"}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {post.status === "published" ? (
                    <Link href={`/blog/${post.slug}`} className="text-xs text-clay hover:underline">View</Link>
                  ) : null}
                  <form action={deleteBlogPostAction}>
                    <input type="hidden" name="id" value={post.id} />
                    <button type="submit" className="text-[0.625rem] uppercase tracking-wider text-clay-dark hover:underline">Delete</button>
                  </form>
                </div>
              </div>
              <form action={updateBlogPostAction} className="mt-3 grid gap-2">
                <input type="hidden" name="id" value={post.id} />
                <BlogFields post={post} />
                <div>
                  <button type="submit" className="border border-ink px-3 py-1.5 text-xs uppercase tracking-wider hover:bg-sand">Save</button>
                </div>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
