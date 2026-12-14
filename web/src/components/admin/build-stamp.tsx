/**
 * The build that served this page. A stale copy of the shop, the panel or the
 * sign-in page is easy to spot by comparing these values with the latest
 * commit.
 */
export function BuildStamp() {
  const commit = (process.env.NEXT_PUBLIC_BUILD_COMMIT ?? "local").slice(0, 7);
  const builtAt = process.env.NEXT_PUBLIC_BUILD_TIME;
  const builtLabel = builtAt
    ? new Date(builtAt).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Kolkata",
      })
    : null;

  return (
    <span>
      Build {commit}
      {builtLabel ? ` · ${builtLabel} IST` : ""}
    </span>
  );
}
