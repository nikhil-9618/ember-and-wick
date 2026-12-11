# The 3D landing page — `/` and `/experience`

The 3D landing page is the homepage. `/` and `/experience` render the same page from
`web/src/components/experience/experience-landing.tsx`; `/experience` keeps its own title and points
its canonical URL at `/`. The shop, cart and checkout are unchanged.

## Mobile hero layout

On a phone the hero is split into two zones so the candle can never sit under the words:

- The words occupy the top ~44 % of the viewport (title, sub-line, two buttons).
- The canvas is a separate box from 44 % to 100 %, so the 3D candle is drawn only in the lower part.
- From `md` (768 px) up the canvas fills the hero and the words sit on the left, as before.

There is no hard edge between the zones: the glow layer spans the whole hero and the scrims inside
the canvas box are transparent at its top edge.

## Homepage copy

The hero reads `getHomepage()`, the same document the admin Homepage editor saves. Headline, sub-line,
eyebrow and both buttons change from `/admin/homepage` with no deploy. A blank field falls back to the
shipped copy, and the second button is hidden when its label is blank. Keep the headline short
(about 40 characters). Long copy still fits, but it eats into the space above the candle on a phone.

## What was built

| Section | Source of content | File |
| --- | --- | --- |
| Pinned hero with a procedural 3D candle | `/admin/homepage` copy (eyebrow, headline, sub-line, both button labels and links); product image as the fallback poster | `web/src/components/experience/experience-landing.tsx`, `web/src/components/experience/candle-scene.tsx` |
| Ingredients | Claims already published on the storefront (beeswax, soy, FSC wicks, essential oils) | `page.tsx` |
| Mood discovery | Live categories with at least one active product; links to `/shop?category=…` | `listCategories()` |
| Product showcase | Live featured products, prices, variants, stock, ratings | `listProducts()`, `getProductBySlug()` |
| Quick add | The existing `POST /api/v1/cart`; unauthenticated visitors go to `/login` | `web/src/components/experience/quick-add.tsx` |
| Brand story | The process copy already used on the homepage (small batches, 62 °C pour, seven-day cure, kraft packing) | `page.tsx` |
| Gifting | Existing gifting category and checkout note | `page.tsx` |
| Reviews | Published reviews from the live database, shown unedited | `listPublishedReviews()` |
| Trust row | Real policies from `web/src/lib/brand.ts` and Razorpay messaging | `page.tsx` |
| Closing CTA and footer | Store links | `page.tsx` |

No product, price, stock level, review or category is hardcoded. On an empty catalogue the page
shows the same "restocking" message as the storefront.

## 3D asset inventory

There is no GLB/GLTF file. The candle is generated in code with Three.js primitives:

| Object | Geometry | Material |
| --- | --- | --- |
| Glass vessel | open cylinder, 64 segments | `MeshPhysicalMaterial`, transparent, low roughness |
| Rim and base | torus + cylinder | standard, warm ivory |
| Wax | cylinder + top disc | standard, rough, low emissive |
| Wick | thin cylinder | standard, dark wood colour |
| Flame | two additive cones + canvas glow sprite | `MeshBasicMaterial`, additive |
| Embers | 70–160 point sprites | additive points |
| Contact shadow | plane with a canvas radial gradient | basic, transparent |

The scene adds one dependency, `three`, and no binary asset. It is imported dynamically inside the
effect, so the storefront bundle does not carry it.

## Motion

- Hero headline: word-by-word lift, CSS only.
- Scroll: the candle turns while the hero is pinned; the camera eases closer.
- Pointer: a small lean on devices with a fine pointer.
- Flame: layered sine flicker on scale, rotation and light intensity.
- Reveals: `IntersectionObserver` adds `data-revealed`; content is visible in the server HTML.
- Hover: image scale and product detail reveal.
- Page entrance: the existing `RouteTransition` wrapper.

`prefers-reduced-motion: reduce` disables the 3D scene (a still product image is shown), the word
animation, the glow breathing and all reveal transitions. The page never depends on JavaScript to
show its text, prices or links.

## Performance and fallbacks

- One canvas for the whole page; no second 3D scene.
- Pixel ratio capped at 1.75 (1.3 on small screens); fewer embers on mobile.
- Rendering pauses when the canvas is off screen or the tab is hidden.
- Geometry, materials and the renderer are disposed on unmount.
- No WebGL, a failed context or reduced motion shows a still image instead.
- Images use `next/image` with responsive `sizes`.

## SEO and accessibility

- Unique title, description, canonical `/experience`, Open Graph and Twitter metadata.
- `Organization` and `ItemList`/`Product` JSON-LD built from live products.
- `/experience` is in `sitemap.xml`; it is a distinct URL, so it does not duplicate the storefront.
- One `h1`, ordered `h2`/`h3`, labelled navigation, skip link from the root layout, visible focus
  rings, alt text on every image, `aria-hidden` on the decorative canvas.
- The global site header and footer are hidden on this route only, through
  `body:has(.experience-root)`; the page has its own navigation and footer.

## Brand assets

Vector files in `web/public/brand/`:

| File | Use |
| --- | --- |
| `emblem.svg` | Standalone symbol, ink and clay |
| `emblem-reversed.svg` | Symbol for dark surfaces |
| `logo-horizontal.svg` | Symbol + EMBER & WICK, light backgrounds |
| `logo-horizontal-reversed.svg` | Same lockup, dark backgrounds |
| `monogram.svg` | E&W in a thin ring |
| `logo-monochrome.svg` | One-colour version for stamps and single-colour print |
| `email-header.svg` | 240 × 48 transparent header for transactional email |

The React version used on the page is `web/src/components/brand/brand-mark.tsx`; it inherits
`currentColor`, so it works on ivory and charcoal without a second file.

Email clients do not render SVG reliably (Gmail blocks it). Export `email-header.svg` to PNG at
2× (480 × 96) before using it in an email template. No rasteriser was available in this
environment, so the PNG is not committed.

## Verification performed

- `npx tsc --noEmit` — exit 0.
- `npx vitest run` — 17 files, 162 tests passed.
- `npm run build` — exit 0; `/experience` appears in the route manifest.
- Production server against a seeded MongoDB: `/experience` returned HTTP 200 with three live
  products, three live categories, published reviews, `Add to cart` buttons and `InStock` JSON-LD.
- Browser check at 1440 × 900 and 390 × 844: candle renders, no horizontal overflow, headline
  spacing correct.
- Not verified: a real add-to-cart from this page while signed in, checkout, and a live payment.
  Those paths reuse the existing cart and checkout code and were not exercised here.

## The storefront theme

The landing page sets the look for the whole shop. Every customer-facing page now uses the same dark
surface (`#0f0c0a`), warm secondary surface (`#171310`), ivory text, sand secondary text, clay accent
and hairline borders (`border-ivory/12`). Primary buttons are ivory with dark text.

The admin panel keeps the light surface on purpose: it is a dense working tool, and dark forms are
harder to scan. `app/admin/(panel)/layout.tsx` and `app/admin/login/page.tsx` set `bg-ivory text-ink`
on their own wrapper.

The change was made by swapping the old light utilities for the dark ones in the storefront files
(`bg-ivory` → `bg-[#0f0c0a]`, `text-ink` → `text-ivory`, `text-ink-soft` → `text-sand/70`,
`border-line` → `border-ivory/12`, `bg-sand` → `bg-[#171310]`). The colour tokens in `globals.css`
are unchanged, so the landing page and the admin panel keep working.
