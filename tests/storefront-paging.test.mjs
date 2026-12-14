// Run with: npm test
// lib/storefront-paging.ts has no imports, so it is transpiled and run as it is.

import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, dirname } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import ts from "typescript"

const here = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(here, "..", "lib", "storefront-paging.ts"), "utf8")
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const out = join(mkdtempSync(join(tmpdir(), "storefront-paging-")), "storefront-paging.mjs")
writeFileSync(out, js)
const P = await import(pathToFileURL(out).href)

test("page numbers from the address", () => {
  assert.equal(P.pageNumber("3"), 3)
  assert.equal(P.pageNumber(undefined), 1)
  assert.equal(P.pageNumber("0"), 1)
  assert.equal(P.pageNumber("-2"), 1)
  assert.equal(P.pageNumber("2.5"), 1)
  assert.equal(P.pageNumber("abc"), 1)
})

test("a list in pages", () => {
  const list = Array.from({ length: 130 }, (_, i) => i)
  const one = P.paginate(list, 1)
  assert.deepEqual([one.items.length, one.page, one.pages, one.total], [60, 1, 3, 130])
  const last = P.paginate(list, 3)
  assert.deepEqual([last.items[0], last.items.length], [120, 10])
  assert.equal(P.paginate(list, 99).page, 3, "past the end shows the last page")
  const small = P.paginate([1, 2, 3], 2)
  assert.deepEqual([small.items, small.page, small.pages], [[1, 2, 3], 1, 1], "a short list is one page")
  assert.equal(P.paginate([], 1).pages, 1)
})

test("today's sites stay under the big-site line", () => {
  // The largest site before the library had 72 products (Reddy Ice).
  assert.ok(P.BIG_SITE > 72)
  assert.equal(P.paginate(Array(72).fill(0), 1, P.pageSizeFor(72)).pages, 1, "every list on today's sites is one page")
  assert.equal(P.pageSizeFor(1316), P.PAGE_SIZE)
  assert.equal(P.paginate(Array(1316).fill(0), 1, P.pageSizeFor(1316)).pages, 22)
  assert.equal(P.pageSizeFor(0), 1)
})

test("products links keep the category and search", () => {
  assert.equal(P.productsHref("acme", {}), "/sites/acme/products")
  assert.equal(P.productsHref("acme", { category: "pvc", page: 1 }), "/sites/acme/products?category=pvc")
  assert.equal(P.productsHref("acme", { category: "pvc", q: "exit sign", page: 2 }), "/sites/acme/products?category=pvc&q=exit+sign&page=2")
})
