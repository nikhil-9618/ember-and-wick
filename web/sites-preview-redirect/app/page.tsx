/**
 * Never rendered: `next.config.ts` redirects every path to the live store
 * before routing reaches this page. It exists so the App Router has a route to
 * build.
 */
export default function Page() {
  return (
    <main>
      <p>
        Ember &amp; Wick is served at{" "}
        <a href="https://ember-and-wick.vercel.app">ember-and-wick.vercel.app</a>.
      </p>
    </main>
  );
}
