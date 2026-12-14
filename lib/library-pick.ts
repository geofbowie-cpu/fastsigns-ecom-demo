// Pure rules for bringing a Catalog Studio library product into the demo
// product bank. Catalog Studio holds the full product library (RUKH is its
// source of truth) plus the products that are approved but have no SKU yet.
//
// No imports on purpose: tests/library-pick.test.mjs transpiles this one file
// and runs it, and both the search route and the bring-in route share it.

/** The fields of a Studio library item this app reads (GET /api/v2/library). */
export type StudioItem = {
  id: string
  sku?: string | null
  name?: string | null
  size_raw?: string | null
  width_in?: string | number | null
  height_in?: string | number | null
  category?: string | null
  status?: string | null
  review_state?: string | null
  restricted_to_brand?: string | null
  attrs?: { sides?: unknown; gallery_links?: unknown } | null
  primary_media?: { url?: string | null; status?: string | null; w?: number | null; h?: number | null } | null
}

/** What the picker shows and the bring-in route works from. */
export type LibraryPick = {
  id: string
  /** "sku": a finished RUKH product. "no_sku": approved for use, no SKU yet. */
  kind: "sku" | "no_sku"
  sku: string | null
  name: string
  size: string
  sides: string
  category: string | null
  /** The one customer this product belongs to in Studio, or null for any. */
  onlyFor: string | null
  /** Where the photo can be read from, or null when there is none. */
  photo: string | null
}

export const RUKH_PHOTO_RE = /^https:\/\/rukherp\.com\/storage\/products\//
export const STUDIO_TAG_PREFIX = "studio:"
/**
 * On every product brought in from the library. A site with no categories and
 * no sets chosen shows the whole product bank; lib/products-db.ts leaves the
 * rows with this tag out of that, so a library product only ever shows on a
 * site whose set was turned on.
 */
export const LIBRARY_TAG = "library"
/** Products per bring-in call: each one copies and resizes a photo. */
export const BRING_IN_BATCH = 8
/** Bring-in calls at once when adding a whole customer (each is BRING_IN_BATCH products). */
export const ADD_ALL_LANES = 3
/** The most products "Add all" takes in one go; past this, narrow the search. */
export const ADD_ALL_MAX = 2500
export const NO_CATEGORY = { slug: "other-products", name: "Other products" }

/**
 * A customer, as RUKH names one: the first letters of its SKUs (WAL, KNC,
 * DHL…). Studio lists by them with ?prefix=. Studio's own customer brands
 * also have approved products with no SKU yet marked for them, which
 * ?brand= brings in beside the SKUs (Studio's lib/brands/customers.ts).
 */
export const CUSTOMER_BRANDS: Readonly<Record<string, { brand: string; name: string }>> = {
  WAL: { brand: "walmart", name: "Walmart" },
  KNC: { brand: "kenco", name: "Kenco" },
  AMZ: { brand: "amazon", name: "Amazon" },
  SCA: { brand: "supplychainsigns", name: "SupplyChainSigns" },
}

/** A customer's SKU start as Studio takes it (2 to 5 letters or digits, upper case), or "". */
export function cleanCustomer(s: unknown): string {
  if (typeof s !== "string") return ""
  const v = s.trim().toUpperCase()
  return /^[A-Z0-9]{2,5}$/.test(v) ? v : ""
}

/** Studio's brand for a customer's no-SKU products, or null when it has none. */
export function customerBrand(prefix: string): string | null {
  return Object.prototype.hasOwnProperty.call(CUSTOMER_BRANDS, prefix) ? CUSTOMER_BRANDS[prefix].brand : null
}

/**
 * The order "Add all" adds in: products with no SKU first, one batch at a time
 * (two of them can share a name, so their slugs are chosen one after another),
 * then the SKUs in batches that may run side by side (a SKU's slug is its own).
 */
export function addAllBatches(items: { id: string; kind: "sku" | "no_sku" }[], size = BRING_IN_BATCH) {
  const cut = (ids: string[]) => {
    const out: string[][] = []
    for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size))
    return out
  }
  return {
    oneByOne: cut(items.filter((x) => x.kind === "no_sku").map((x) => x.id)),
    sideBySide: cut(items.filter((x) => x.kind === "sku").map((x) => x.id)),
  }
}

/** Same rule as the CSV importer: lowercase, alphanumerics and hyphens only. */
export function slugify(s: string): string {
  return (s ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
}

/** A set name as the CSV importer stores it, or "" when nothing usable is left. */
export function cleanSetName(s: unknown): string {
  return typeof s === "string" ? slugify(s).slice(0, 40).replace(/-$/, "") : ""
}

/** A name fit for a storefront: no control characters or list bullets, single spaces. */
export function cleanText(s: unknown, max = 160): string {
  if (typeof s !== "string") return ""
  return s
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/^[\s•⦁●◦*·-]+/, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
}

function num(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN
  return Number.isFinite(n) && n > 0 ? n : null
}

/** `24" × 36"` from RUKH's inches; otherwise the size as it was typed. */
export function sizeText(item: Pick<StudioItem, "size_raw" | "width_in" | "height_in">): string {
  const w = num(item.width_in)
  const h = num(item.height_in)
  if (w && h) return `${w}" × ${h}"`
  return cleanText(item.size_raw, 60)
}

/**
 * Which library products a demo site may show:
 * - "sku": active with a SKU (the finished RUKH products);
 * - "no_sku": proposed, no SKU, and approved by marketing. Waiting, sent-back
 *   and turned-down products are never offered, nor the no-SKU products
 *   marketing typed in itself without a review (drafts and tests among them).
 */
export function pickKind(item: StudioItem): LibraryPick["kind"] | null {
  const sku = (item.sku ?? "").trim()
  if (item.status === "active" && sku) return "sku"
  if (item.status === "proposed" && !sku && item.review_state === "approved") return "no_sku"
  return null
}

/**
 * The photo to read: Studio's own copy when it is ready, else RUKH's link.
 * `resolve` turns a Studio media URL into an absolute one (a local Studio
 * answers with a path).
 */
export function photoOf(item: StudioItem, resolve: (url: string) => string = (u) => u): string | null {
  const m = item.primary_media
  if (m && m.status === "ready" && typeof m.url === "string" && m.url) return resolve(m.url)
  const links = item.attrs?.gallery_links
  const link = Array.isArray(links) ? links[0] : null
  return typeof link === "string" && RUKH_PHOTO_RE.test(link) ? link : null
}

/** A Studio item as a pick, or null when it is not one a site may show. */
export function toPick(item: StudioItem, resolve?: (url: string) => string): LibraryPick | null {
  const kind = pickKind(item)
  const name = cleanText(item.name)
  if (!kind || !item.id || !name) return null
  const sides = cleanText(item.attrs?.sides, 40)
  return {
    id: item.id,
    kind,
    sku: kind === "sku" ? (item.sku ?? "").trim() : null,
    name,
    size: sizeText(item),
    sides: /^(single|double)-sided$/i.test(sides) ? sides : "",
    category: cleanText(item.category, 60).replace(/[\s/]+$/, "") || null,
    onlyFor: cleanText(item.restricted_to_brand, 60) || null,
    photo: photoOf(item, resolve),
  }
}

/** The tag that ties a demo product back to its Studio product. Tags are not shown on sites. */
export function studioTag(id: string): string {
  return STUDIO_TAG_PREFIX + id
}

/** The Studio product id a demo product row came from, or null. */
export function studioIdOf(tags: unknown): string | null {
  if (!Array.isArray(tags)) return null
  const t = tags.find((x) => typeof x === "string" && x.startsWith(STUDIO_TAG_PREFIX))
  return typeof t === "string" ? t.slice(STUDIO_TAG_PREFIX.length) : null
}

/**
 * The slug a pick gets in a set.
 *
 * `products.slug` is the key of the whole product bank and a product belongs
 * to one set, so the same Studio product brought into two sets must be two
 * rows. Otherwise the second bring-in would move the product out of the first
 * set and off the sites that show it.
 *
 * - `mine`: Studio id → slug of the rows this set already holds (a second
 *   bring-in updates the same row);
 * - `taken`: every slug already used by another product, or handed out
 *   earlier in this call.
 */
export function chooseSlug(
  pick: Pick<LibraryPick, "id" | "sku" | "name">,
  setName: string,
  mine: ReadonlyMap<string, string>,
  taken: ReadonlySet<string>,
): string {
  const kept = mine.get(pick.id)
  if (kept) return kept
  const base = (slugify(pick.sku || "") || slugify(pick.name).slice(0, 60).replace(/-$/, "")) || "product"
  if (!taken.has(base)) return base
  const inSet = `${base}-${slugify(setName)}`
  if (!taken.has(inSet)) return inSet
  return `${base}-${slugify(pick.id).slice(0, 8)}`
}

/** The category a pick is filed under: the one the admin chose, else Studio's own, else a catch-all. */
export function categoryFor(pick: Pick<LibraryPick, "category">, chosen?: { slug: string; name: string } | null) {
  if (chosen) return chosen
  const slug = slugify(pick.category ?? "")
  return slug && pick.category ? { slug, name: pick.category } : NO_CATEGORY
}

/**
 * The columns a bring-in writes. Everything else (price, description, lead
 * time, minimums, featured) keeps its default on a new product and whatever an
 * admin typed on one that is brought in again.
 *
 * Studio's description is left out on purpose: on a product without a SKU it
 * holds the rep's note to marketing, which a customer must not read.
 */
export function productRow(pick: LibraryPick, slug: string, setName: string, category: string) {
  return {
    slug,
    name: pick.name,
    category,
    short_desc: [pick.size, pick.sides].filter(Boolean).join(" · "),
    sizes: pick.size ? [pick.size] : [],
    tags: [LIBRARY_TAG, studioTag(pick.id), ...(pick.sku ? [pick.sku] : ["no-sku"])],
    import_tag: setName,
  }
}
