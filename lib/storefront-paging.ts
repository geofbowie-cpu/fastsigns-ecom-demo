// Storefront lists for big sites. A site filled from the product library can
// hold a whole customer (Walmart: 1,300+ products); listing them all on one
// page would load every photo and a very long page. Past BIG_SITE products a
// site's lists come in pages and its sections show a preview with a link to
// the rest. Every site made before the library is well under BIG_SITE, so
// those sites look exactly as before.

/** A site with more products than this is "big". */
export const BIG_SITE = 120
/** Products per page in a list (a category, a search). */
export const PAGE_SIZE = 60
/** Products a category section shows on a big site's All products page. */
export const SECTION_PREVIEW = 12
/** Products the v2 home page shows on a big site. */
export const HOME_PREVIEW = 24

/** Products per page for a site of `siteTotal` products: every list on a site that is not big is one page. */
export function pageSizeFor(siteTotal: number): number {
  return siteTotal > BIG_SITE ? PAGE_SIZE : Math.max(1, siteTotal)
}

/** ?page= as a page number: a whole number from 1, else 1. */
export function pageNumber(raw: unknown): number {
  const v = typeof raw === "string" ? Number(raw) : NaN
  return Number.isInteger(v) && v >= 1 && v <= 100_000 ? v : 1
}

/** One page of `list`. A list of `size` or fewer is one page holding all of it. */
export function paginate<T>(list: T[], page: number, size = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(list.length / size))
  const p = Math.min(Math.max(1, page), pages)
  return { items: list.slice((p - 1) * size, p * size), page: p, pages, total: list.length }
}

/** A storefront products URL with its category, search and page (page 1 is left out). */
export function productsHref(slug: string, opts: { category?: string | null; q?: string | null; page?: number }) {
  const p = new URLSearchParams()
  if (opts.category) p.set("category", opts.category)
  if (opts.q) p.set("q", opts.q)
  if (opts.page && opts.page > 1) p.set("page", String(opts.page))
  const qs = p.toString()
  return `/sites/${slug}/products${qs ? `?${qs}` : ""}`
}
