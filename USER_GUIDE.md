# FASTSIGNS Demo Builder — User Guide

For the FASTSIGNS sales and account team. This is the tool you use to
spin up branded prospect "demo" sites — fully working mock storefronts
with the prospect's logo, colors, and a curated product catalog you can
walk them through on a call or share via link.

Production: <https://fastsigns-demos.vercel.app>

---

## 1. Logging in

Go to <https://fastsigns-demos.vercel.app> → you'll be sent to the master
login screen → enter the master password (ask Geof).

You stay logged in for 7 days on each device.

---

## 2. The master dashboard

`/master` lists every campaign site. Each row has:

- **Live URL** — the shareable prospect link, e.g.
  `fastsigns-demos.vercel.app/reddy-ice`
- **Status** — Demo or Live
- **Edit** button
- **Delete** (use sparingly)

---

## 3. Creating a new campaign

Click **+ New site** in the top right.

1. **Display name** — e.g. "Reddy Ice", "Boeing"
2. **Slug** — auto-generated from the name. **Fixed after creation**,
   so pick something clean (`reddy-ice`, `the-boeing-company`).
3. **Domain (optional)** — if you enter the prospect's domain (e.g.
   `reddyice.com`) we'll auto-pull their logo, colors, and tagline via
   Brandfetch. You can override everything afterwards.

Click **Create** — you land on the edit screen.

---

## 4. Editing a campaign

The edit screen has several sections:

### Identity
- Display name, admin email.

### Brand
- **Re-fetch from domain** — re-runs Brandfetch on the domain (handy if
  the initial fetch missed something).
- **Colors** — Primary, Accent, Nav text, CTA text. Pickers + hex input.
- **Show pricing** — toggle pricing visibility for the prospect.
- **Logo** — upload a PNG with transparent background.
- **Hero heading / subheading / hero image** — top-of-page content.

### Imported product sets
Toggle which batches of imported products appear in this site's
catalog. Products are tagged by import batch — useful when you've
imported a "safety signage" set vs "trade show" set.

### Product overrides
The advanced section — per-product image swaps. Each row has the
product image cell (see below).

#### Product image cell

Hover the thumbnail to see three icons:
- 👁  **View** — opens the image in a lightbox
- ✏️  **Edit** — opens the image picker with Upload / Brand image /
   Mockup options
- ✕  **Remove** — clears the image

Clicking the thumbnail itself also opens the lightbox.

#### Mockup editor

When editing a product image, choose **Mockup generator** to place the
brand logo onto a product photo.

- **Click the logo** to select it (the dashed bounding box appears).
- **Click empty canvas** to deselect (box disappears).
- **Drag** the logo body to move.
- **Drag the corner handles** to scale.
- **Drag the rotation handle** (top, ↻ icon) to rotate.
- **Color filters** — Original / Black / White / Invert.
- **Perspective** — Horizontal/Vertical skew sliders.
- **Opacity** — 10–100%.
- **Drop shadow** — toggle on, then adjust blur, offset, and color.
- **Alignment** — turn on the **grid** for rule-of-thirds + center guides,
  or use **Center H / V / Both**. Dragging near the middle snaps to center.
- **Logo library** (left panel) — paste any logo URL; remove any logo
  with the × button.
- **✓ Use as product image** — saves the composite as the product image.
  Selection handles and the grid are never baked into the saved image.

**Editing or removing a placed logo:** placements are no longer permanent.
Re-open the editor on a product that already has a logo and it says **"Edit
placed logo"** — it restores everything (position, size, shadow) on the
original image so you can adjust it. **"Remove logo"** reverts to the original
product image.

> **Note on green specks:** if you ever see faint green marks on a saved image,
> it's a stale browser cache — **hard-refresh** (Cmd+Shift+R) or use an
> Incognito window, then re-save the product. Images saved before the fix keep
> the marks until re-saved.

### Storefront design
Each site can use the **Legacy** design or the newer **v2** utility-first
layout — pick it in the "Storefront design" section. You can switch back and
forth anytime; it only changes how the storefront looks.

### Ordering (cart + purchase orders)
Turn on ordering per site with the **cart** option. When on, products show an
**Add to order** button with a quantity stepper, and a cart where the customer
reviews their order. Before submitting, they must fill in a **required contact
section** (first name, last name, business email, phone).

On submit:
- The order is saved and the customer sees a reference number.
- The **rep** (the site's contact email) gets a purchase-order email with the
  items and the customer's contact info.
- The **customer** gets a friendly confirmation email from FASTSIGNS Ely.

See every order and whether its email was delivered at **Master → Orders**.

Some products have **vendor minimums** (e.g. lanyards 100 in packs of 100,
mugs 48). Those default to the minimum quantity and won't let a customer order
below it — nothing to configure per site. To set a minimum on another product,
use the **Minimum order qty** / **Pack increment** fields in Master → Products.

### Popup
A marketing overlay for the site — off by default. Turn it on in the **Popup**
section and pick one of two modes:

- **Built-in modal** — we build the popup for you. Fill in a headline, body
  copy, an optional image, a button label and link, and the dismiss text. It
  picks up the site's brand colors. Use **Preview popup** to see it without
  saving.
- **Pasted code** — paste the embed snippet from HubSpot (or whatever tool the
  campaign uses) and we show it in a popup frame on every page of the site, so
  the content fields above don't apply. A normal HubSpot **form** embed works
  here: leave **Show in a frame** on and we draw the popup around it. Turn that
  off only if your snippet already makes its own popup (a HubSpot pop-up CTA,
  for instance) — otherwise the form renders down at the foot of the page and
  looks like nothing happened. Only paste code from a source you trust — it runs
  as-is on the live site. Pasted code can't be previewed in the admin; save,
  then open the site to check it.

Then choose the behaviour:

- **Show it** — after a delay (default 5 seconds), immediately on load, after
  the visitor scrolls a set percentage, or on exit intent (when their mouse
  leaves the top of the window). Exit intent falls back to the delay on phones
  and tablets, which have no exit intent.
- **Show again after** — how many days before a visitor who has already seen it
  sees it again. Default 7. Set 0 to show it on every page view.

The popup appears on every page of that site. While you're signed in as an
admin it always shows and is never counted, so you can keep previewing it —
that also means your own views won't skew the numbers.

### Access control
- **Allowed domains** — comma-separated. Empty means the portal is
  public (anyone with the URL gets in). Non-empty (e.g. `reddyice.com,
  arcticglacier.com`) means the prospect must enter their work email
  and receive a magic link.

### Site status
- **Demo** vs **Live**. Live shows the contact-to-order CTAs and the rep
  contact bar to visitors. **You must set a contact email before you can
  promote a site to Live** — the button stays greyed until you do.
- There's no per-user ownership: any admin can edit any site, regardless of
  who created it.

Save at the bottom.

---

## 5. Sharing the demo

Each campaign has a clean shareable URL:

```
https://fastsigns-demos.vercel.app/[slug]
```

For example: `https://fastsigns-demos.vercel.app/reddy-ice`

- If `Allowed domains` is empty, send the link directly — the prospect
  lands on the homepage.
- If `Allowed domains` is set, the link redirects to the login screen
  where they enter their work email and receive a magic link. Emails are
  sent via Resend from `noreply@rfq.ely.fastsigns.com` (reliable, no
  rate-limit). Once a prospect is signed in, their session lasts 7 days.

---

## 6. Importing products

`Master → Import` has two tabs.

**Product library.** Search Catalog Studio's product library: every
finished RUKH product, plus the products marketing has approved that have
no SKU yet. Tick the ones you want, choose where they go, and press Add.

- **One site** puts them on that site only, straight away. A site's edit
  screen has an "Add from the product library" link under Custom products
  that opens this tab with the site already chosen.
- **A shared set** is for several sites: name the set, then turn it on for
  each site under "Imported product sets" in its edit screen.

Each product comes in with its name, size, category and photo. The
library has no prices, so a product shows without one until you type it
under `Master → Products`. Adding the same product again refreshes its
name, size and photo from the library and keeps the price and description
you typed. A product marked "Only for Walmart" (or another customer) is
that customer's in Catalog Studio: add it to that customer's site only.

**A whole customer at once.** Type the start of the customer's SKUs in the
**Customer** box (WAL for Walmart, KNC for Kenco, AMZ for Amazon, SCA for
SupplyChainSigns, or any other, such as DHL), then press **Add all WAL…**.
The screen counts every match first (for Walmart: about 1,300 with a SKU,
plus the approved Walmart products with no SKU yet) and says where they
will go; press **Add all** to start. Keep the page open while the photos
copy: Walmart takes a few minutes. **Stop** halts it part-way. Press Add
all again any time, for instance after RUKH adds new SKUs: the products
already there are refreshed, not doubled, and the new ones are added.
Search words and the filters narrow what Add all takes. It adds up to
2,500 at a time.

A site with that many products shows them in pages: past 120 products, the
All products page shows the first 12 of each category with "See all", a
category or a search shows 60 a page, and the v2 home page shows 24 with
"See all N products". Smaller sites look as before.

**CSV upload.** Upload a CSV of product rows. Tag the import batch so you
can later toggle it on/off per campaign in the "Imported product sets"
section of the edit screen.

---

## 7. Users

`Master → Users` lists who's authorized on the master admin allow-list.
Each user can sign in with **either** their own password (set a password
per user right on this page) **or** an email magic link. Any admin can edit
any site — there's no per-user ownership.

---

## 8. Tracking

Google Tag Manager (`GTM-NFMTDM7P`) fires on every page including
prospect sites and the master admin. Talk to marketing about which
events to wire up.

**Master → Analytics** also has its own in-app numbers per site: page views,
product views, clicks, searches, and popup views. Click a site for its detail
view, which breaks the popup down into shown / CTA clicks / dismissed and a
click-through rate. Admin previews are excluded from all of it.

---

## Troubleshooting

| Symptom                                       | Likely cause / fix                                       |
| --------------------------------------------- | -------------------------------------------------------- |
| Prospect didn't get the magic link email      | Check spam. Delivery is via Resend now (no rate limit).  |
| Magic link arrives but link doesn't work      | Redirect URL not allowlisted in Supabase dashboard.      |
| Green specks on a saved product image         | Stale browser cache — hard-refresh / Incognito, re-save. |
| Placed logo won't change / looks stuck        | Re-open editor → "Edit placed logo" (or "Remove logo").  |
| Can't promote a site to Live (button greyed)  | Add a contact email first, then the Live button enables. |
| Rep didn't get a purchase-order email         | Check Master → Orders for delivery status + any error.   |
| New changes aren't on the live site           | Vercel auto-deploy is flaky. Ask Geof to re-deploy.      |
| "Site not found" on prospect URL              | Slug typo or campaign hasn't been created yet.           |

If something else breaks, ping Geof.
