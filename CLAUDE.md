@AGENTS.md

# FASTSIGNS Demo Builder — agent notes

This file is for future Claude / agent sessions. Read top to bottom before
making changes; the gotchas are non-obvious.

## What this is

Multi-tenant ecom demo platform. The FASTSIGNS sales team uses a master
admin to spin up branded prospect "campaign" sites. Each campaign is a
tenant row in `ecom_demos.tenants` plus optional product overrides.

Sites can run one of two storefront designs (`tenants.theme`: `legacy` |
`v2`) and can optionally enable a cart / purchase-order flow
(`tenants.enable_cart`). Live sites collect required buyer contact details,
email a PO to the rep + a confirmation to the buyer, and record delivery
status. See "Features" below.

- Repo: `/Users/geofbowie/fastsigns-ecom-demo/`
- Production: <https://fastsigns-demos.vercel.app>
- Vercel project: `fastsigns-demos`
- Supabase project: `ctqyjwotffoclbhymyos` ("ecom-demo") — **NOT** the DAM
  project (`icbgcexnpuuoyagsetbn`). Don't confuse them. Both exist.

## URL routing

`next.config.ts` rewrites `/:slug` → `/sites/:slug` (with reserved-path
exclusions for `master`, `api`, `auth`, `sites`, `_next`). So tenant URLs
stay clean (`/reddy-ice`) while the file-system layout is conventional
(`app/sites/[slug]/...`).

| URL                              | Component                                |
| -------------------------------- | ---------------------------------------- |
| `/`                              | `app/page.tsx` → `redirect("/master")`   |
| `/master/login`                  | `app/master/login/page.tsx` (password)   |
| `/master/(authed)/*`             | Protected master admin pages             |
| `/:slug`                         | `app/sites/[slug]/(protected)/page.tsx`  |
| `/:slug/login`                   | `app/sites/[slug]/login/page.tsx`        |

## Auth

- **Master admin** — supports BOTH password and magic-link. Password:
  `portal_users.password_hash` (scrypt via `lib/password.ts`), checked by
  `/api/auth/master-password-login`. Magic link: `/api/auth/master-magic-link`
  → `/auth/master-callback` → `/api/auth/set-master-session`. Session is an
  HMAC-signed cookie via `lib/master-auth.ts`. There is also a legacy
  `MASTER_ADMIN_PASSWORD` shared password.
  - **Route Handlers must set cookies on the `NextResponse` object**
    (`setMasterSessionOnResponse(res)` + `res.cookies.set(...)`), NOT via
    `cookies()` from `next/headers` (that's Server-Actions-only and silently
    fails to send the cookie in a route handler).
- **Tenant portal** — gated by `tenants.allowed_domains` (text[]).
  Empty array = public portal. Non-empty = magic-link flow.
  Callback at `/auth/tenant-callback` reads the access_token and POSTs to
  `/api/auth/set-tenant-session` which sets the tenant cookie.

## Email (Resend — this IS how email is sent now)

All transactional email goes through **Resend** in `lib/email.ts`.
- Env: `RESEND_API_KEY` (send-only key), `EMAIL_FROM=noreply@rfq.ely.fastsigns.com`
  (verified Resend domain). `PO_NOTIFY_EMAIL` gets BCC'd on every PO.
- Functions: `sendMagicLinkEmail`, `sendPurchaseOrderEmail`,
  `sendOrderConfirmationEmail`.
- **`reply_to` must be a valid address or omitted** — guest orders carry a
  placeholder like `"(not signed in)"` which Resend rejects and that kills the
  entire send. PO reply-to uses the buyer's business email.

## Schema (Supabase `ecom_demos` schema)

- `tenants` — id, slug, name, brand (jsonb), allowed_domains text[],
  enabled_categories[], product_overrides jsonb, admin_email, status,
  import_tags[], **enable_cart bool** (default false; Reddy Ice always off),
  **theme text** (`legacy` | `v2`, default `legacy`), **popup jsonb**
  (marketing popup config; `{}` / `{"enabled": false}` = off — see `lib/popup.ts`)
- `tenant_visitors` — tenant_id, email, last_seen_at, sign_in_count
- `portal_users` — master admin allow-list; **password_hash** (scrypt)
- `products` — product catalog; **min_order_qty int**, **order_increment int**
  (vendor minimum + pack size; null = no minimum)
- `categories`
- `orders` — cart submissions. tenant_id/slug, customer_email, items jsonb,
  order_notes, **contact_first_name/last_name/email/phone** (required at
  submit), **po_email_to/po_email_status(`sent`|`failed`)/po_email_sent_at/
  po_email_error** (delivery audit trail). Surfaced at `/master/orders`.

`product_overrides` per-product shape (jsonb): `{ disabled, price, imageUrl,
featured, logoPlacement }`. `logoPlacement` (see `lib/product-bank.ts`
`LogoPlacementSpec`) stores the editable logo placement — baseImageUrl,
logoUrl, colorFilter, transform, shadow — so a placed logo can be re-edited
or removed instead of being a permanent flat composite.

## Key files

- `next.config.ts` — `/:slug` → `/sites/:slug` rewrites
- `app/layout.tsx` — GTM (`GTM-NFMTDM7P`), Providers, ConditionalShell
- `app/master/(authed)/sites/[id]/edit/EditSiteForm.tsx` — the heart of
  the master admin (~1300 lines). Brand editor, color pickers,
  product overrides, image management.
- `app/master/(authed)/sites/[id]/edit/MockupEditor.tsx` — canvas-based
  logo placement editor. Selection/handles/perspective/skew, plus **drop
  shadow**, a **centering grid** (rule-of-thirds + center cross-hairs, blue,
  default off) with **Center H/V/Both** buttons + snap-to-center, and
  **editable/removable placement** (saves `logoPlacement` spec, reopens on the
  ORIGINAL base). `selectedRef` hides handles and `capturingRef` hides the grid
  during the `toDataURL` capture. **SVG logos are rasterized server-side via
  `/api/master/rasterize`** before drawing — see the green-artifact gotcha.
- `app/master/(authed)/orders/page.tsx` — admin Orders view (PO delivery status)
- Popup: `lib/popup.ts` (shape + `resolvePopup`), `components/popup/PopupModal.tsx`
  (presentational, shared by storefront + admin preview),
  `app/sites/[slug]/(protected)/_popup/SitePopup.tsx` (trigger, frequency cap,
  embed injection, tracking), `app/master/(authed)/sites/[id]/edit/PopupEditor.tsx`
- `app/api/master/rasterize/route.ts` — Sharp SVG→PNG rasterizer (SSRF-guarded)
- Product library (Catalog Studio): `lib/library-pick.ts` (pure rules: which
  Studio products a site may show, slugs, the row written; tested by
  `npm test`), `lib/studio-library.ts` (signs in to Studio, reads
  `/api/v2/library` + `/details`, reads photos), `lib/library-photo.ts`
  (copies a photo, 1600 px WebP), `app/api/master/library/{search,all,bring-in,thumb}`,
  `app/master/(authed)/import/{ImportTabs,LibraryPicker,CsvImport}.tsx`
- Cart/PO flow: `app/sites/[slug]/(protected)/_cart/*` (CartProvider,
  AddToCartButton, CartButton), `.../cart/CartClient.tsx` (review + required
  contact form), `app/api/cart/submit/route.ts` (validates minimums + contact,
  persists order, emails PO + confirmation)
- v2 storefront: `app/sites/[slug]/(protected)/_v2/*`,
  `.../products/_v2/*`, `.../products/[productSlug]/_v2/*`,
  `components/v2/ui/*`, `lib/fonts.ts`, `lib/utils.ts` (cn helper). Each page
  checks `tenant.theme === "v2"` and lazy-imports the v2 component.
- `lib/orders-db.ts` — createOrder / listOrders / markOrderEmail / orderReference
- `lib/email.ts` — Resend transactional email (magic link, PO, confirmation)
- `lib/order-qty.ts` — minimum/increment helpers (client + server share these)
- `lib/master-auth.ts` — master password + HMAC cookie session
- `lib/tenant-auth.ts` — per-slug HMAC cookie for tenant visitors
- `lib/supabase.ts` — `adminClient()` and `publicClient()`, both
  schema-scoped to `ecom_demos`
- `lib/supabase-auth.ts` — auth clients (public schema, for `auth.users`)
- `app/api/auth/tenant-magic-link/route.ts` — `signInWithOtp` call
- `app/auth/tenant-callback/route.ts` — handles both legacy
  `?token_hash=...` and modern hash-based redirects via inline script
- `app/api/auth/set-tenant-session/route.ts` — validates access_token, sets cookie

## Features

- **Per-tenant storefront design** — `tenants.theme` (`legacy` | `v2`). Toggle
  in the edit form's "Storefront design" section. Each page route checks the
  flag and lazy-imports the v2 component; legacy is untouched.
- **Cart / purchase orders** — opt-in per site (`enable_cart`). Add-to-order
  controls on listing + detail (v2 and legacy), a cart review page with a
  **required buyer contact form** (first/last name, business email, phone),
  and submit → persist `orders` row → email PO to rep + confirmation to buyer.
  Delivery status is tracked on the order and shown at `/master/orders`.
- **Product minimums** — `min_order_qty` + `order_increment` per product.
  Qty defaults to the minimum, steps by the increment, snaps to valid values;
  enforced client- and server-side.
- **Logo placement editor** — drop shadow, centering grid + center buttons +
  snap, and editable/removable placements. SVG logos rasterized via Sharp.
- **Product library** — `Master → Import → Product library` reads Catalog
  Studio's library (repo `~/amznsigns-catalog`, RUKH is its source of truth)
  as one Studio account (`STUDIO_URL`, `STUDIO_EMAIL`, `STUDIO_PASSWORD`) and
  brings ticked products into a site's own set (`site-{slug}`, turned on for
  the site) or a shared set. Offered: active with a SKU, and proposed with no
  SKU whose `review_state` is `approved`. Each row carries tags `library`,
  `studio:<studio id>` and the SKU (or `no-sku`); a second bring-in into the
  same set updates that row (name, size, category, photo) and keeps price,
  description and minimums. Nothing writes to Studio.
  **A whole customer:** the Customer box is a SKU start (`prefix=WAL`; WAL,
  KNC, AMZ, SCA also send Studio's `brand`, which brings that customer's
  approved no-SKU products too). "Add all" reads every match through
  `/api/master/library/all` (500 per call, up to `ADD_ALL_MAX`), then runs the
  bring-in in batches of 8: no-SKU ones one at a time (their slugs can
  collide), SKU ones `ADD_ALL_LANES` side by side. Walmart: 1,316 products.
- **Marketing popup** — opt-in per site (`tenants.popup.enabled`), edited in the
  edit form's "Popup" section. Two modes: `embed` (paste a HubSpot-style
  snippet, injected verbatim; `embedFramed` — default true — wraps it in our own
  overlay, since a HubSpot *form* embed renders inline and would otherwise land
  invisibly at the foot of the page) or `modal`
  (headline / body / image / CTA button rendered by `PopupModal` in the site's
  brand colors). Trigger is `load` | `delay` | `scroll` | `exit`; a
  `frequencyDays` cooldown is kept in `localStorage`. Fires `popup_shown`,
  `popup_dismissed`, `popup_cta_click` into `site_events`.

## Gotchas

- **Two Supabase projects on the same Supabase account** — `ecom-demo`
  is `ctqyjwotffoclbhymyos`, DAM is `icbgcexnpuuoyagsetbn`. Always
  double-check which one you're hitting. Supabase dashboard sometimes
  loads the wrong one — use the direct project URL:
  `https://supabase.com/dashboard/project/ctqyjwotffoclbhymyos`.
- **Dropping a schema that's in the project's "Exposed Schemas" list
  breaks PostgREST.** If you ever `DROP SCHEMA xxx CASCADE` on a
  Supabase project, first remove it from the API exposed-schemas list
  via the Management API (`PATCH /v1/projects/{ref}/postgrest`).
  Otherwise PostgREST returns `PGRST002` on all requests until config
  is fixed.
- **New tables created via raw SQL need an explicit GRANT** or the app's
  PostgREST/supabase-js calls fail with `permission denied` (42501) even though
  direct `supabase db query` works (it uses a privileged connection). After
  `create table ecom_demos.foo (...)`, run
  `grant select, insert, update, delete on ecom_demos.foo to service_role;`
  then `notify pgrst, 'reload schema';`. All app DB access is via the
  service-role `adminClient`, so granting `service_role` is sufficient.
- **Vercel git auto-deploy isn't firing.** Pushes to `main` don't
  trigger deploys. Use `npx vercel --prod --yes` manually (auto-aliases the
  production domain). The `git-main` Vercel alias is a stale pointer — ignore it.
- **Email is via Resend now** (see Email section). The old "use Supabase
  built-in mail / don't use Resend" guidance is obsolete. `RESEND_API_KEY`
  and `EMAIL_FROM` ARE set in production.
- **Green artifacts on logo-placed products = SVG-on-canvas chroma fringe.**
  The browser's `<canvas>` rasterizes SVG logos (with `feColorMatrix` filters)
  with green fringing on high-contrast edges, which bakes into the saved PNG.
  PNG/JPG logos are fine; only SVGs. Fix: the editor proxies SVG logos through
  `/api/master/rasterize` (Sharp), which is clean. If green ever returns, first
  suspect a **stale client bundle** (hard-refresh / incognito) — the fix is
  client-side JS. Composites saved before the fix keep baked-in green until
  re-saved. (Do NOT reintroduce green as a UI color in this editor.)
- **Minimums are enforced server-side too.** `app/api/cart/submit` re-validates
  every line against `products.min_order_qty`/`order_increment` via
  `lib/order-qty.ts` — client checks are not authoritative.
- **`enable_cart` defaults false; never enable Reddy Ice** (live marketing).
- **A HubSpot form embed is not a popup.** It renders inline wherever the div
  lands, so `embedFramed` defaults to true and `PopupModal` supplies the overlay
  via its `children` branch. Only turn framing off for a snippet that positions
  itself (a pop-up CTA, a tag manager). HubSpot sizes its iframe by postMessage
  a beat after insert — a `height: 0px` reading right after injection is normal.
- **Popup embed code runs verbatim on the tenant site.** It's a master-admin-only
  field, so it's length-bounded but deliberately not sanitised — pasting a hostile
  snippet is equivalent to owning the page. `innerHTML` doesn't execute `<script>`,
  so `SitePopup` rebuilds each script node; don't "simplify" that away.
- **Admin previews always see the popup and never log popup events** (the layout
  passes `preview={isAdmin}`), so previewing doesn't burn the frequency cap or
  inflate analytics. Same rationale as `PageViewTracker`'s `disabled`.
- **GTM is loaded site-wide** including `/master/*`. Add a GTM exclusion
  if you need clean analytics.
- **Two Vercel projects existed earlier** (`fastsigns-demos` and
  `fastsigns-ecom-demo`). The duplicate was deleted. Repo is linked to
  `fastsigns-demos`.

- **Supabase reads stop at 1,000 rows without saying so.** A site with a whole
  customer holds more, so `getProducts`, `getCategories`, `getAllProducts`
  and `listImportTags` read in pages (`readAll` in `lib/products-db.ts`, with
  `slug` as the last order so pages don't overlap). Any new read of
  `products` that can pass 1,000 rows needs the same.
- **Big sites list in pages** (`lib/storefront-paging.ts`): past `BIG_SITE`
  (120) products a category or search shows 60 a page (`?page=`), All
  products previews 12 per category, and the v2 home shows 24. Under 120
  nothing changes, so today's sites look as before.
- **Library products never show on a site that chose nothing.** A site with no
  categories and no sets shows the whole bank; `getProducts`/`getCategories`
  leave out rows tagged `library` there. A product belongs to ONE set
  (`products.slug` is the key), so the same Studio product in two sets is two
  rows (`chooseSlug`); never "move" a row between sets.
- **The Studio account must be marketing** to see every approved no-SKU
  product: Studio shows a rep only the approved ones on the Custom designs
  shelf. Studio's `description` on a no-SKU product is the rep's note to
  marketing, so a bring-in never copies it.

## When in doubt

`FUTURE.md` tracks pending work and known issues. `USER_GUIDE.md` is
written for the sales/account team and is useful context for what the
app *does*.
