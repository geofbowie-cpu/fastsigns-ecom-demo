// Run with: npm test
// The rules in lib/library-pick.ts have no imports, so this transpiles that one
// file with the TypeScript the project already has and runs it as it is.

import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, dirname } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import ts from "typescript"

const here = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(here, "..", "lib", "library-pick.ts"), "utf8")
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const out = join(mkdtempSync(join(tmpdir(), "library-pick-")), "library-pick.mjs")
writeFileSync(out, js)
const L = await import(pathToFileURL(out).href)

const ID = "11111111-2222-4333-8444-555555555555"
const rukh = {
  id: ID,
  sku: "AMZAVL6597",
  name: "Sharps Disposal Notice Vinyl Sticker",
  size_raw: "11.5 x 6.75",
  width_in: "11.5",
  height_in: "6.75",
  category: "Large Decals",
  status: "active",
  review_state: null,
  restricted_to_brand: null,
  attrs: {
    sides: "Single-Sided",
    gallery_links: ["https://rukherp.com/storage/products/5f75/image-gallery/AMZAVL6597_web01-1.png"],
  },
  primary_media: { url: "https://x.supabase.co/storage/v1/object/sign/media/a.png?token=t", status: "ready" },
}
const concept = {
  id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
  sku: null,
  name: "⦁\tWMT - Approved Images (Sam Walton)",
  size_raw: "26x38",
  width_in: null,
  height_in: null,
  category: "ACM Direct Print/",
  status: "proposed",
  review_state: "approved",
  restricted_to_brand: "walmart",
  attrs: {},
  primary_media: { url: "/m/tok/product/p.jpg", status: "ready" },
}

test("which library products a site may show", () => {
  assert.equal(L.pickKind(rukh), "sku")
  assert.equal(L.pickKind(concept), "no_sku")
  for (const review_state of [null, "waiting", "sent_back", "turned_down"]) {
    assert.equal(L.pickKind({ ...concept, review_state }), null, review_state)
  }
  assert.equal(L.pickKind({ ...rukh, status: "archived" }), null)
  assert.equal(L.pickKind({ ...rukh, status: "new" }), null)
  assert.equal(L.pickKind({ ...rukh, sku: " " }), null, "active without a SKU")
  assert.equal(L.toPick({ ...rukh, name: "  " }), null, "no name")
})

test("a RUKH product as a pick", () => {
  const p = L.toPick(rukh)
  assert.deepEqual(p, {
    id: ID,
    kind: "sku",
    sku: "AMZAVL6597",
    name: "Sharps Disposal Notice Vinyl Sticker",
    size: '11.5" × 6.75"',
    sides: "Single-Sided",
    category: "Large Decals",
    onlyFor: null,
    photo: "https://x.supabase.co/storage/v1/object/sign/media/a.png?token=t",
  })
})

test("an approved product with no SKU as a pick", () => {
  const p = L.toPick(concept, (u) => "http://127.0.0.1:9" + u)
  assert.equal(p.kind, "no_sku")
  assert.equal(p.sku, null)
  assert.equal(p.name, "WMT - Approved Images (Sam Walton)", "the bullet and tab are gone")
  assert.equal(p.size, "26x38", "the size as it was typed")
  assert.equal(p.category, "ACM Direct Print", "no trailing slash")
  assert.equal(p.onlyFor, "walmart")
  assert.equal(p.photo, "http://127.0.0.1:9/m/tok/product/p.jpg")
})

test("the photo: Studio's copy when ready, else RUKH's link, else none", () => {
  const link = rukh.attrs.gallery_links[0]
  assert.equal(L.photoOf({ ...rukh, primary_media: null }), link)
  assert.equal(L.photoOf({ ...rukh, primary_media: { url: "x", status: "processing" } }), link)
  assert.equal(L.photoOf({ ...rukh, primary_media: null, attrs: { gallery_links: ["https://evil.example/a.png"] } }), null)
  assert.equal(L.photoOf({ ...rukh, primary_media: null, attrs: { gallery_links: "nope" } }), null)
  assert.equal(L.photoOf({ ...rukh, primary_media: null, attrs: null }), null)
})

test("slugs: a product keeps its row in a set and never moves between sets", () => {
  const pick = { id: ID, sku: "AMZAVL6597", name: "Sharps" }
  const none = new Map()
  assert.equal(L.chooseSlug(pick, "site-acme", none, new Set()), "amzavl6597")
  // another set already holds the same SKU: this set gets its own row
  assert.equal(L.chooseSlug(pick, "site-acme", none, new Set(["amzavl6597"])), "amzavl6597-site-acme")
  assert.equal(
    L.chooseSlug(pick, "site-acme", none, new Set(["amzavl6597", "amzavl6597-site-acme"])),
    "amzavl6597-11111111",
  )
  // brought in before: the same row, whatever else is taken
  const mine = new Map([[ID, "amzavl6597-site-acme"]])
  assert.equal(L.chooseSlug(pick, "site-acme", mine, new Set(["amzavl6597"])), "amzavl6597-site-acme")
  // no SKU: from the name
  assert.equal(
    L.chooseSlug({ id: ID, sku: null, name: "WMT - Approved Images (Sam Walton)" }, "s", none, new Set()),
    "wmt-approved-images-sam-walton",
  )
  assert.equal(L.chooseSlug({ id: ID, sku: null, name: "!!!" }, "s", none, new Set()), "product")
})

test("the row a bring-in writes", () => {
  const row = L.productRow(L.toPick(rukh), "amzavl6597", "site-acme", "large-decals")
  assert.deepEqual(row, {
    slug: "amzavl6597",
    name: "Sharps Disposal Notice Vinyl Sticker",
    category: "large-decals",
    short_desc: '11.5" × 6.75" · Single-Sided',
    sizes: ['11.5" × 6.75"'],
    tags: ["library", "studio:" + ID, "AMZAVL6597"],
    import_tag: "site-acme",
  })
  assert.ok(!("description" in row), "a rep's note to marketing never reaches a site")
  assert.ok(!("starting_price" in row), "a price typed here survives a second bring-in")
  assert.equal(L.studioIdOf(row.tags), ID)
  assert.equal(L.studioIdOf(["outdoor"]), null)
  const noSku = L.productRow(L.toPick(concept), "wmt", "site-acme", "other-products")
  assert.deepEqual(noSku.tags, ["library", "studio:" + concept.id, "no-sku"])
})

test("categories and set names", () => {
  assert.deepEqual(L.categoryFor({ category: "Large Decals" }), { slug: "large-decals", name: "Large Decals" })
  assert.deepEqual(L.categoryFor({ category: null }), L.NO_CATEGORY)
  assert.deepEqual(L.categoryFor({ category: "Coro" }, { slug: "banners", name: "Banners" }), { slug: "banners", name: "Banners" })
  assert.equal(L.cleanSetName("Warehouse Safety!"), "warehouse-safety")
  assert.equal(L.cleanSetName(""), "")
  assert.equal(L.cleanSetName(null), "")
})

test("a customer is the start of its SKUs", () => {
  assert.equal(L.cleanCustomer(" wal "), "WAL")
  assert.equal(L.cleanCustomer("knc"), "KNC")
  assert.equal(L.cleanCustomer("CP2"), "CP2")
  assert.equal(L.cleanCustomer("W"), "", "one letter is too short")
  assert.equal(L.cleanCustomer("WALMART"), "", "six letters is too long")
  assert.equal(L.cleanCustomer("WA-L"), "")
  assert.equal(L.cleanCustomer(null), "")
  assert.equal(L.customerBrand("WAL"), "walmart", "Walmart's approved no-SKU products come too")
  assert.equal(L.customerBrand("DHL"), null)
  assert.equal(L.customerBrand("toString"), null)
})

test("Add all: no-SKU products one batch at a time, then the SKUs side by side", () => {
  const items = [
    ...Array.from({ length: 19 }, (_, i) => ({ id: `s${i}`, kind: "sku" })),
    ...Array.from({ length: 10 }, (_, i) => ({ id: `n${i}`, kind: "no_sku" })),
  ]
  const { oneByOne, sideBySide } = L.addAllBatches(items)
  assert.deepEqual(oneByOne.map((b) => b.length), [8, 2])
  assert.ok(oneByOne.flat().every((id) => id.startsWith("n")))
  assert.deepEqual(sideBySide.map((b) => b.length), [8, 8, 3])
  assert.ok(sideBySide.flat().every((id) => id.startsWith("s")))
  assert.equal(new Set([...oneByOne.flat(), ...sideBySide.flat()]).size, 29, "every product once")
  assert.ok(L.BRING_IN_BATCH <= 8 && L.ADD_ALL_LANES >= 1 && L.ADD_ALL_MAX >= 1316, "a whole Walmart fits in one go")
})
