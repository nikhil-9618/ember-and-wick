/**
 * A post-sign-in destination must be an in-app path (EW-07).
 *
 * `next.startsWith("/")` is not enough: `//evil.example` and `/\evil.example`
 * both start with a slash and browsers resolve them to another origin. Only the
 * pathname, query and fragment of a relative URL on this site are accepted.
 */
export function safeNext(value: string | null | undefined, fallback = "/account"): string {
  if (!value) return fallback;
  if (value.length > 512) return fallback;
  if (!value.startsWith("/")) return fallback;
  if (value.startsWith("//") || value.includes("\\")) return fallback;
  try {
    const url = new URL(value, "https://store.invalid");
    if (url.origin !== "https://store.invalid") return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
