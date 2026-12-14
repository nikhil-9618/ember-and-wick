/**
 * The placeholder shown while a page fetches its data.
 *
 * It lives inside a single route segment, never at the app root: a loading file
 * at the top starts the HTML stream before the page runs, and a page that then
 * calls `notFound()` can only answer 200. Used by /shop and /account, which
 * have nothing to report as missing.
 */
export function PageSkeleton() {
  return (
    <div className="shell py-16" aria-busy="true" aria-live="polite">
      <div className="m-skeleton h-4 w-24 bg-[#171310]" />
      <div className="m-skeleton mt-4 h-9 w-72 bg-[#171310]" />
      <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div key={index}>
            <div className="m-skeleton aspect-4/3 bg-[#171310]" />
            <div className="m-skeleton mt-4 h-3 w-20 bg-[#171310]" />
            <div className="m-skeleton mt-2 h-4 w-40 bg-[#171310]" />
          </div>
        ))}
      </div>
      <span className="sr-only">Loading</span>
    </div>
  );
}
