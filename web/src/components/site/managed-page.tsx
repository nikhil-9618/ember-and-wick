import type { ManagedPage } from "@/lib/services/content";

/**
 * Renders a page the studio edited in Pages & Policies. Plain text is split on
 * blank lines into paragraphs, so no HTML from the admin panel is ever injected.
 */
export function ManagedPageView({ page, eyebrow = "Policies" }: { page: ManagedPage; eyebrow?: string }) {
  const paragraphs = page.body
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);

  return (
    <article className="shell max-w-3xl py-12 md:py-16">
      <p className="eyebrow">{eyebrow}</p>
      <h1 className="mt-3 text-4xl">{page.title}</h1>
      {page.summary ? <p className="mt-3 text-sm text-ink-soft">{page.summary}</p> : null}
      {page.updatedAt ? (
        <p className="mt-2 text-xs text-ink-soft">
          Last updated {new Date(page.updatedAt).toLocaleDateString("en-IN", { dateStyle: "long" })}
        </p>
      ) : null}
      <div className="mt-10 space-y-4 text-sm leading-relaxed text-ink-soft">
        {paragraphs.length === 0 ? (
          <p>This page has not been written yet.</p>
        ) : (
          paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)
        )}
      </div>
    </article>
  );
}
