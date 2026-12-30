import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CmsProse } from "@/components/site/cms-prose";
import { getBlogPostBySlug, listBlogPosts } from "@/lib/services/cms";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const post = await getBlogPostBySlug(slug).catch(() => null);
  if (!post) return { title: "Article" };
  return {
    title: post.title,
    description: post.excerpt || undefined,
    alternates: { canonical: `/blog/${post.slug}` },
    openGraph: {
      type: "article",
      title: post.title,
      description: post.excerpt || undefined,
      images: post.coverImageUrl ? [post.coverImageUrl] : undefined,
    },
  };
}

export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getBlogPostBySlug(slug);
  if (!post) notFound();

  const others = (await listBlogPosts(false)).filter((item) => item.slug !== post.slug).slice(0, 3);
  const published = post.publishedAt ?? post.createdAt;

  return (
    <article className="shell max-w-3xl py-12 md:py-16">
      <p className="text-xs text-sand/50">
        <Link href="/blog" className="hover:text-ivory">
          Insights
        </Link>{" "}
        / {post.category ?? "Studio notes"}
      </p>
      <h1 className="mt-4 text-4xl md:text-5xl">{post.title}</h1>
      <p className="mt-3 text-xs text-sand/60">
        By {post.author} ·{" "}
        <time dateTime={published}>{new Date(published).toLocaleDateString("en-IN", { dateStyle: "long" })}</time>
      </p>
      {post.coverImageUrl ? (
        <div className="relative mt-8 aspect-16/9 overflow-hidden bg-[#171310]">
          <img src={post.coverImageUrl} alt={post.title} className="h-full w-full object-cover" />
        </div>
      ) : null}
      {post.excerpt ? <p className="mt-8 text-lg text-sand/80">{post.excerpt}</p> : null}
      <CmsProse text={post.body} className="mt-6" />

      <div className="mt-12 border-t border-ivory/12 pt-8">
        <Link href="/shop" className="bg-ivory px-6 py-3 text-sm text-ink hover:bg-sand">
          Shop the collection
        </Link>
      </div>

      {others.length > 0 ? (
        <section className="mt-14 border-t border-ivory/12 pt-8">
          <h2 className="text-2xl">More from the studio</h2>
          <ul className="mt-5 space-y-3">
            {others.map((item) => (
              <li key={item.id}>
                <Link href={`/blog/${item.slug}`} className="text-sand/70 hover:text-ivory">
                  {item.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
