import type { Metadata } from "next";
import Link from "next/link";
import { listBlogPosts } from "@/lib/services/cms";

export const metadata: Metadata = {
  title: "Insights",
  description: "Candle care, materials, studio news and small-batch notes from the Ember & Wick studio in Bengaluru.",
  alternates: { canonical: "/blog" },
};

function formatDate(value: string | null): string {
  if (!value) return "";
  return new Date(value).toLocaleDateString("en-IN", { dateStyle: "medium" });
}

export default async function BlogPage() {
  const posts = await listBlogPosts(false);

  return (
    <div className="shell max-w-5xl py-12 md:py-16">
      <p className="eyebrow">Insights</p>
      <h1 className="mt-3 text-4xl md:text-5xl">Notes from the studio.</h1>
      <p className="mt-4 max-w-2xl text-sand/70">
        Care guides, material notes, industry updates and news from the pouring bench.
      </p>

      {posts.length === 0 ? (
        <p className="mt-10 border border-ivory/12 bg-ivory/[0.03] p-6 text-sm text-sand/70">
          The first articles are being written. In the meantime, browse the{" "}
          <Link href="/shop" className="text-[#d99055] underline underline-offset-4">
            candle collection
          </Link>{" "}
          or read our{" "}
          <Link href="/pages/care" className="text-[#d99055] underline underline-offset-4">
            candle care guide
          </Link>
          .
        </p>
      ) : (
        <div className="mt-10 grid gap-8 sm:grid-cols-2">
          {posts.map((post) => (
            <article key={post.id} className="group border border-ivory/12 bg-ivory/[0.03]">
              <Link href={`/blog/${post.slug}`} className="block">
                <div className="relative aspect-16/9 overflow-hidden bg-[#171310]">
                  {post.coverImageUrl ? (
                    <img
                      src={post.coverImageUrl}
                      alt={post.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_30%,#3a2a1e,#141110)]" />
                  )}
                </div>
                <div className="p-5">
                  <p className="text-[0.625rem] uppercase tracking-[0.16em] text-sand/50">
                    {post.category ? `${post.category} · ` : ""}
                    {formatDate(post.publishedAt ?? post.createdAt)}
                  </p>
                  <h2 className="mt-2 text-2xl leading-tight text-ivory group-hover:text-clay">{post.title}</h2>
                  {post.excerpt ? <p className="mt-2 text-sm leading-relaxed text-sand/70">{post.excerpt}</p> : null}
                  <span className="mt-4 inline-block text-xs uppercase tracking-[0.16em] text-clay">Read the article →</span>
                </div>
              </Link>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
