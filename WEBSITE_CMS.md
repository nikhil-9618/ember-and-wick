# Website Pages and CMS — Ember & Wick

Last updated: 30 December 2026.

The public website has ten content areas. Each one reads from MongoDB, and each one has an
admin editor so the studio can change text, images and listings without a developer. Public pages
load fresh data on every request, so a saved change is visible on the next page load. Every admin
action also calls `revalidatePath` and writes an entry to the audit log.

## Pages and where to edit them

| # | Page | Public path | Admin editor | Data source |
| --- | --- | --- | --- | --- |
| 1 | Home | `/` (same as `/experience`) | Website → **Homepage** | `settings` document `homepage_content` (hero, company introduction, USPs), live catalogue, published reviews |
| 2 | About Us | `/about` | Website → **About page** | `settings` document `about_content` (mission, vision, story, milestones, achievements, team, image) |
| 3 | Services / Products | `/services`, `/shop`, `/products/[slug]` | Website → **Pages & Policies** for the `/services` intro; **Products** and **Collections** for the catalogue | `pages` (`services`), live categories and products |
| 4 | Blog / Insights | `/blog`, `/blog/[slug]` | Website → **Insights (Blog)** | `blog_posts` (draft / published) |
| 5 | Careers | `/careers`, `/careers/[slug]` | Website → **Careers** | `pages` (`careers` intro), `job_openings`, `job_applications` |
| 6 | Contact Us | `/contact` | Website → **Pages & Policies** for the intro; **Settings** (Super Admin) for email, phone, address and hours | `pages` (`contact`), `settings` document `store_settings`, `contact_messages` |
| 7 | Clients & Partners | `/partners` | Website → **Clients & Partners** | `partners` (client / business partner / strategic alliance) |
| 8 | Testimonials / Reviews | `/testimonials` | Website → **Testimonials** for stories; **Reviews** for real product reviews | `testimonials`, `reviews` (published only) |
| 9 | FAQs | `/faq`, `/account/faqs` | Website → **FAQs** | `faqs` (published only; built-in answers show only while the list is empty) |
| 10 | Privacy Policy & Terms | `/privacy`, `/terms`, `/refund-policy` | Website → **Pages & Policies** | `pages` (`privacy`, `terms`, `refund-policy`) |

All ten pages are linked from the site header, the site footer and the landing page footer. The
sitemap includes the static pages, published articles and open job roles.

## Admin panel controls

The **Website** group in the admin navigation contains:

- **Homepage** — hero eyebrow, headline, sub-headline, button labels and links; company
  introduction (eyebrow, title, text); up to 6 USPs, one per line as `Title | Short text`.
- **About page** — eyebrow, headline, introduction, main image link, mission, vision, story,
  achievements (one per line), journey (`Year | Title | Detail` per line), team
  (`Name | Role | Short bio` per line). Up to 12 milestones, 16 team members, 12 achievements.
- **Insights (Blog)** — add, edit, publish/unpublish (draft) and delete articles. Fields: title,
  slug (lowercase words with dashes), author, category, cover image link, excerpt, body. A unique
  index rejects a duplicate slug with a clear message.
- **Careers** — add, edit, open/close and delete job openings (full time, part time, internship,
  contract). The Applications list shows every application with name, email, phone, optional
  portfolio link and cover letter. A status selector moves each application between New, Reviewed,
  Shortlisted and Not moving forward.
- **Clients & Partners** — add, edit, publish/hide and delete entries. Fields: name, type, logo
  image link, website link, description, position, published.
- **Testimonials** — add, edit, publish/hide and delete customer stories. Fields: customer name,
  role, company, quote, rating 1–5, photo link, position, published.
- **FAQs** — add, edit, publish as draft and delete questions, with category and position order.
- **Pages & Policies** — edit title, summary and body for privacy, terms, refund policy, shipping,
  care, products and services, contact and careers; reset restores the built-in content.
- **Media Library** — upload an image or add a video link; copy the link for any image field;
  delete an item. Images must be JPEG, PNG, WebP or GIF, detected from the file bytes, and at most
  2 MB. Uploads are stored in MongoDB and served at `/api/v1/media/[id]` with long cache headers.
  Video links are stored as links only.
- **Banners** — announcement strips on the storefront.
- **Settings** (Super Admin only) — support email, phone, studio address, support hours, storefront
  announcement and gift note template.

### Text formatting

Bodies (blog, story, page bodies, job descriptions) are plain text and are never injected as
HTML. Blank lines start a new paragraph. A line starting with `## ` becomes a heading, `### ` a
sub-heading, and `- ` a list item. Inline HTML is shown as text.

### Validation

Every form validates on the server before it saves: required lengths, slug pattern
(`lowercase-words-with-dashes`), HTTPS links where a URL is required, rating 1–5, and numeric
positions. Failures return to the same page with a one-line message and save nothing.

## Access and permissions

All CMS screens and server actions require the `cms` capability:

- **Super Admin** — full access to every CMS area and Settings.
- **Marketing / Content Manager** — full access to the CMS areas; no access to Settings, Staff or
  the audit log.
- Every other staff role — no access to the Website group.
- Customers — no access; admin pages redirect to `/admin/login`.

The permission matrix is defined once in `web/src/lib/permissions.ts`. The admin navigation hides
areas a role cannot open, but each page and each server action re-checks the same rule on the
server. Denied page visits are written to the audit log as `authz.denied`, and every content
change writes an entry such as `blog.created`, `job_application.updated` or `media.deleted`.

## Public endpoints and forms

- `POST /api/v1/careers/apply` — the online application form. Rate limited to 5 per hour per IP,
  accepts only open roles, one application per email address per role, validated with Zod
  (`jobApplicationSchema`).
- `POST /api/v1/contact` — the contact form (existing, unchanged).
- `GET /api/v1/media/[id]` — public image delivery from the media library.
- Admin media uploads use `POST /api/v1/admin/media` (session plus `cms` write, same-origin check)
  and `DELETE /api/v1/admin/media?id=…`.

## Preview-only environment settings

Two settings exist for hosted previews behind a reverse proxy, which rewrites the Host header:

- `TRUSTED_ORIGINS` — comma-separated extra origins accepted by the API same-origin check
  (`web/src/lib/http.ts`).
- `PREVIEW_HOST` — comma-separated preview hostnames. It allows Next.js Server Actions from that
  origin (`experimental.serverActions.allowedOrigins` in `web/next.config.ts`), allows dev
  resources, and omits the frame guard so the preview can render in an iframe.

Both are empty in production. Leave them unset on Vercel. Do not add a real production origin to
`TRUSTED_ORIGINS`.

## Verification record (30 December 2026)

Checked with the production build served locally (`next start`) against a disk-backed MongoDB
replica set on port 27018, signed in as a Super Admin through the browser:

| Area | Add | Edit | Delete / other | Public page reflects change |
| --- | --- | --- | --- | --- |
| Insights (Blog) | Pass | Pass | Pass (404 after delete) | Yes |
| Careers openings | Pass | Pass | Pass (404 after delete) | Yes |
| Careers applications | Public form submitted in browser | Status changed to Shortlisted | — | Admin list shows the application |
| Clients & Partners | Pass | Pass | Pass | Yes |
| Testimonials | Pass | Pass | Pass | Yes |
| About page | — | Pass | Restored to defaults | Yes |
| Homepage intro and USPs | — | Pass | Restored | Yes |
| Settings (hours, address) | — | Pass | Restored | Yes (`/contact`) |
| FAQs | Pass | Pass | Pass | Yes |
| Pages & Policies (`/services`) | — | Pass | Reset to built-in | Yes |
| Media Library | Image upload via file input, bytes served as `image/png` | — | Delete (404 after) | URL works |

Notes from the run:

- Blog edit and delete were submitted with the browser form's `requestSubmit()` because the test
  driver's auto-scroll put the button under the sticky site header. The real server action ran.
  Create used a pointer click. Every other form used a real mouse click or keyboard Enter.
- `TRUSTED_ORIGINS` and `PREVIEW_HOST` were added during this pass because the preview proxy
  rewrites the Host header; without them the admin sign-in (API) and all admin forms (Server
  Actions) were rejected as cross-origin in the preview. They are preview-only and empty in
  production.
- Not checked: mobile viewports, and real email delivery of job application alerts (owner
  alert email uses the existing Resend path and is not observed here).

### Live production check (30 December 2026)

Commit `bc00717` is live on `https://www.emberandwick.cv`. Signed in as the owner admin through
`/admin/login` in the browser, all on the live site:

| Area | Add | Edit | Delete | Public page reflects change |
| --- | --- | --- | --- | --- |
| Insights (Blog) | Pass | Pass | Pass (404 after delete) | Yes |
| Careers openings | Pass | Pass | Pass (404 after delete) | Yes |

- Blog post `live-test-article-20261230-1508`: add returned `Article added.` and the post showed
  on `/blog` and `/blog/[slug]`. Edit returned `Article saved.`; admin and public pages showed the
  new title and excerpt, and the old title was gone. Delete returned `Article deleted.`; the post
  left `/admin/blog` and `/blog`, and `/blog/[slug]` returned 404.
- Job opening `live-test-role-20261230-1512`: add returned `Job opening added.` and the role
  showed on `/careers` and `/careers/[slug]`. Edit returned `Job opening saved.`; admin and
  public pages showed the new title and description, and the old title was gone. Delete returned
  `Job opening deleted.`; the role left `/admin/careers` and `/careers`, and `/careers/[slug]`
  returned 404.
- All forms were used with real clicks in the browser. Sign-out used the real Sign out button;
  `/api/v1/auth/logout` returned 200, and `/admin` then redirected to `/admin/login`.
- No test records remain in production.
