"use client"

// Master → Import → Product library. Search Catalog Studio's library (every
// finished RUKH product, plus the approved products with no SKU yet), tick
// the ones a site should show, and add them to one site or to a shared set.
// A customer (the start of its SKUs: WAL, KNC…) narrows the list, and "Add
// all" adds every product that matches, a few batches at a time.

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import {
  ADD_ALL_LANES,
  ADD_ALL_MAX,
  BRING_IN_BATCH,
  CUSTOMER_BRANDS,
  addAllBatches,
  cleanCustomer,
  cleanSetName,
  type LibraryPick,
} from "@/lib/library-pick"

export type PickerSite = { id: string; slug: string; name: string; status: "demo" | "live" }
export type PickerCategory = { slug: string; name: string }

type Item = LibraryPick & { in_set: boolean }
type Show = "all" | "sku" | "no_sku"
type Result = {
  id: string
  name?: string
  slug?: string
  status: "added" | "updated" | "skipped"
  photo?: "copied" | "none" | "failed"
  reason?: string
}
type BulkItem = { id: string; kind: "sku" | "no_sku"; name: string; photo: boolean }
type Bulk =
  | { phase: "counting"; found: number }
  | { phase: "ready"; items: BulkItem[]; tooMany: boolean }

const SHOWS: { id: Show; label: string }[] = [
  { id: "all", label: "All" },
  { id: "sku", label: "With a SKU" },
  { id: "no_sku", label: "Approved, no SKU yet" },
]
const MAX_CHOSEN = 200
const NAMES_SHOWN = 20

function titleCase(s: string): string {
  return s.replace(/(^|[\s-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase())
}

const n = (x: number) => x.toLocaleString("en-US")
const plural = (x: number, one: string, many = `${one}s`) => `${n(x)} ${x === 1 ? one : many}`

/** "the first 20 names, and 5 more" */
function someNames(names: string[]): string {
  if (names.length <= NAMES_SHOWN) return names.join(", ")
  return `${names.slice(0, NAMES_SHOWN).join(", ")}, and ${n(names.length - NAMES_SHOWN)} more`
}

/** One bring-in call: its results, or the reason it failed. */
async function sendBatch(ids: string[], where: Record<string, string>): Promise<Result[] | string> {
  try {
    const res = await fetch("/api/master/library/bring-in", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids, ...where }),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) return json.error ?? "The products could not be added. Try again."
    return ((json.results ?? []) as Result[]).filter(Boolean)
  } catch {
    return "The products could not be added. Check the connection and try again."
  }
}

export default function LibraryPicker({
  ready,
  sites,
  initialSite,
  sharedSets,
  categories,
}: {
  ready: boolean
  sites: PickerSite[]
  initialSite: string | null
  sharedSets: string[]
  categories: PickerCategory[]
}) {
  const startSite = sites.find((s) => s.slug === initialSite) ?? null
  const [dest, setDest] = useState<"site" | "set">(startSite || sites.length > 0 ? "site" : "set")
  const [siteId, setSiteId] = useState(startSite?.id ?? "")
  const [setInput, setSetInput] = useState("")
  const [category, setCategory] = useState("")

  const [q, setQ] = useState("")
  const [customer, setCustomer] = useState("")
  const [show, setShow] = useState<Show>("all")
  const [items, setItems] = useState<Item[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [chosen, setChosen] = useState<Map<string, Item>>(new Map())
  const [run, setRun] = useState<{ done: number; total: number } | null>(null)
  const [results, setResults] = useState<Result[] | null>(null)
  const [runError, setRunError] = useState<string | null>(null)
  const [doneFor, setDoneFor] = useState<{ site: PickerSite | null; set: string } | null>(null)
  const [resultNames, setResultNames] = useState<Map<string, string>>(new Map())
  const [bulk, setBulk] = useState<Bulk | null>(null)
  const [bulkError, setBulkError] = useState<string | null>(null)
  const bulkRun = useRef(0)
  const stopRef = useRef(false)

  const site = sites.find((s) => s.id === siteId) ?? null
  const destSet = dest === "site" ? (site ? `site-${site.slug}` : "") : cleanSetName(setInput)
  const latest = useRef(0)
  const prefix = cleanCustomer(customer)
  const customerName = prefix && Object.prototype.hasOwnProperty.call(CUSTOMER_BRANDS, prefix) ? CUSTOMER_BRANDS[prefix].name : null
  const where: Record<string, string> = {
    ...(dest === "site" ? { site_id: siteId } : { set: destSet }),
    ...(category ? { category } : {}),
  }

  const load = useCallback(
    async (cursor: string | null) => {
      const mine = ++latest.current
      setLoading(true)
      setError(null)
      try {
        const p = new URLSearchParams({ show })
        if (q.trim()) p.set("q", q.trim())
        if (prefix) p.set("prefix", prefix)
        if (cursor) p.set("cursor", cursor)
        if (destSet) p.set("set", destSet)
        const res = await fetch(`/api/master/library/search?${p}`)
        const json = await res.json().catch(() => ({}))
        if (mine !== latest.current) return
        if (!res.ok) {
          setError(json.error ?? "The library could not be read. Try again.")
          if (!cursor) {
            setItems([])
            setNextCursor(null)
          }
          return
        }
        const got: Item[] = Array.isArray(json.items) ? json.items : []
        setItems((prev) => {
          if (!cursor) return got
          const seen = new Set(prev.map((x) => x.id))
          return [...prev, ...got.filter((x) => !seen.has(x.id))]
        })
        setNextCursor(typeof json.next_cursor === "string" ? json.next_cursor : null)
      } catch {
        if (mine === latest.current) setError("The library could not be read. Check the connection and try again.")
      } finally {
        if (mine === latest.current) {
          setLoading(false)
          setSearched(true)
        }
      }
    },
    [q, show, prefix, destSet],
  )

  // Search as the words, the customer, the filter or the destination change (a short pause while typing).
  useEffect(() => {
    if (!ready) return
    const t = setTimeout(() => load(null), 300)
    return () => clearTimeout(t)
  }, [ready, load])

  // A count made for other words, customer or filter no longer holds.
  useEffect(() => {
    bulkRun.current++
    setBulk(null)
    setBulkError(null)
  }, [q, show, prefix])

  const chosenList = useMemo(() => Array.from(chosen.values()), [chosen])
  const busy = run !== null
  const matchLabel = prefix
    ? `${prefix}${customerName ? ` (${customerName})` : ""} products${q.trim() ? ` matching \u201c${q.trim()}\u201d` : ""}`
    : `products matching \u201c${q.trim()}\u201d`

  function toggle(item: Item) {
    setChosen((prev) => {
      const next = new Map(prev)
      if (next.has(item.id)) next.delete(item.id)
      else if (next.size < MAX_CHOSEN) next.set(item.id, item)
      return next
    })
  }

  /**
   * Add products in batches: `oneByOne` batches in turn, then `sideBySide`
   * batches `lanes` at a time. Stops at the first refusal, or when Stop is
   * pressed (a batch already sent finishes).
   */
  async function runBatches(oneByOne: string[][], sideBySide: string[][], lanes: number, names: Map<string, string>) {
    const total = [...oneByOne, ...sideBySide].reduce((t, b) => t + b.length, 0)
    const all: Result[] = []
    let done = 0
    let stopped: string | null = null
    stopRef.current = false
    setResults(null)
    setRunError(null)
    setResultNames(names)
    setRun({ done: 0, total })
    const one = async (batch: string[]) => {
      const got = await sendBatch(batch, where)
      if (typeof got === "string") stopped ??= got
      else all.push(...got)
      done += batch.length
      setRun({ done, total })
    }
    for (const batch of oneByOne) {
      if (stopped || stopRef.current) break
      await one(batch)
    }
    let next = 0
    await Promise.all(
      Array.from({ length: Math.min(lanes, sideBySide.length) }, async () => {
        while (!stopped && !stopRef.current && next < sideBySide.length) await one(sideBySide[next++])
      }),
    )
    if (!stopped && stopRef.current && done < total) {
      stopped = `Stopped after ${plural(done, "product")} of ${n(total)}. Add all again to carry on: the ones already added are updated, not doubled.`
    }
    const landed = new Set(all.filter((r) => r.status !== "skipped").map((r) => r.id))
    setChosen((prev) => new Map(Array.from(prev).filter(([id]) => !landed.has(id))))
    setItems((prev) => prev.map((x) => (landed.has(x.id) ? { ...x, in_set: true } : x)))
    setResults(all)
    setRunError(stopped)
    setDoneFor({ site: dest === "site" ? site : null, set: destSet })
    setRun(null)
  }

  async function bringIn() {
    if (!destSet || chosenList.length === 0 || busy) return
    const ids = chosenList.map((x) => x.id)
    const batches: string[][] = []
    for (let i = 0; i < ids.length; i += BRING_IN_BATCH) batches.push(ids.slice(i, i + BRING_IN_BATCH))
    await runBatches(batches, [], 1, new Map(chosenList.map((x) => [x.id, x.name])))
  }

  /** Read every match from the library (a few hundred per call) and show what "Add all" would add. */
  async function countAll() {
    if (busy || (!prefix && !q.trim())) return
    const mine = ++bulkRun.current
    setBulk({ phase: "counting", found: 0 })
    setBulkError(null)
    const found = new Map<string, BulkItem>()
    let cursor: string | null = null
    try {
      do {
        const p = new URLSearchParams({ show })
        if (q.trim()) p.set("q", q.trim())
        if (prefix) p.set("prefix", prefix)
        if (cursor) p.set("cursor", cursor)
        const res = await fetch(`/api/master/library/all?${p}`)
        const json = await res.json().catch(() => ({}))
        if (mine !== bulkRun.current) return
        if (!res.ok) {
          setBulk(null)
          setBulkError(json.error ?? "The library could not be read. Try again.")
          return
        }
        for (const it of (Array.isArray(json.items) ? json.items : []) as BulkItem[]) found.set(it.id, it)
        cursor = typeof json.next_cursor === "string" ? json.next_cursor : null
        setBulk({ phase: "counting", found: found.size })
      } while (cursor && found.size <= ADD_ALL_MAX)
      setBulk({ phase: "ready", items: Array.from(found.values()), tooMany: cursor !== null || found.size > ADD_ALL_MAX })
    } catch {
      if (mine !== bulkRun.current) return
      setBulk(null)
      setBulkError("The library could not be read. Check the connection and try again.")
    }
  }

  async function addAll() {
    if (!bulk || bulk.phase !== "ready" || bulk.tooMany || !destSet || busy) return
    const { oneByOne, sideBySide } = addAllBatches(bulk.items)
    const names = new Map(bulk.items.map((x) => [x.id, x.name]))
    setBulk(null)
    await runBatches(oneByOne, sideBySide, ADD_ALL_LANES, names)
    load(null)
  }

  if (!ready) {
    return (
      <div className="max-w-2xl bg-white rounded-xl border border-gray-200 p-6">
        <h2 className="text-sm font-bold text-gray-900 mb-2">The product library is not connected yet</h2>
        <p className="text-sm text-gray-600">
          This tab reads Catalog Studio&apos;s product library: every finished RUKH product, and the approved products
          that have no SKU yet. It needs Catalog Studio&apos;s address and a Studio account to read with, set as{" "}
          <code className="font-mono bg-gray-100 px-1 rounded text-xs">STUDIO_URL</code>,{" "}
          <code className="font-mono bg-gray-100 px-1 rounded text-xs">STUDIO_EMAIL</code> and{" "}
          <code className="font-mono bg-gray-100 px-1 rounded text-xs">STUDIO_PASSWORD</code> in this app&apos;s settings.
          Until then, use CSV upload.
        </p>
      </div>
    )
  }

  const added = results?.filter((r) => r.status === "added").length ?? 0
  const updated = results?.filter((r) => r.status === "updated").length ?? 0
  const skipped = results?.filter((r) => r.status === "skipped") ?? []
  const noPhoto = results?.filter((r) => r.status !== "skipped" && r.photo !== "copied") ?? []

  return (
    <div>
      <p className="text-sm text-gray-500 mb-5 max-w-2xl">
        Pick from Catalog Studio&apos;s product library: every finished RUKH product, and the approved products that
        have no SKU yet. Each one comes in with its name, size and photo. Prices are not in the library, so a product
        shows without one until you type it under Products.
      </p>

      {/* Where they go */}
      <div className="bg-white rounded-xl border border-gray-200 p-5 mb-5">
        <h2 className="text-sm font-bold text-gray-900 mb-3">Where should they go?</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <label className={`block rounded-lg border-2 p-3 cursor-pointer ${dest === "site" ? "border-blue-600 bg-blue-50" : "border-gray-200"}`}>
            <span className="flex items-center gap-2 text-sm font-semibold text-gray-900">
              <input type="radio" name="dest" checked={dest === "site"} onChange={() => setDest("site")} className="w-3.5 h-3.5" />
              One site
            </span>
            <span className="block text-xs text-gray-500 mt-1 mb-2">They show on this site only, as soon as they are added.</span>
            <select
              value={siteId}
              onChange={(e) => {
                setSiteId(e.target.value)
                setDest("site")
              }}
              aria-label="Site"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">Choose a site…</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.status === "live" ? " (live)" : ""}
                </option>
              ))}
            </select>
          </label>

          <label className={`block rounded-lg border-2 p-3 cursor-pointer ${dest === "set" ? "border-blue-600 bg-blue-50" : "border-gray-200"}`}>
            <span className="flex items-center gap-2 text-sm font-semibold text-gray-900">
              <input type="radio" name="dest" checked={dest === "set"} onChange={() => setDest("set")} className="w-3.5 h-3.5" />
              A shared set
            </span>
            <span className="block text-xs text-gray-500 mt-1 mb-2">
              For several sites. Turn the set on for each site in its edit screen.
            </span>
            <input
              type="text"
              value={setInput}
              list="library-sets"
              onFocus={() => setDest("set")}
              onChange={(e) => setSetInput(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))}
              placeholder="e.g. warehouse-safety"
              aria-label="Set name"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <datalist id="library-sets">
              {sharedSets.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </label>
        </div>
        {dest === "site" && site?.status === "live" && (
          <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
            {site.name} is a live site. Its customers see the products as soon as they are added.
          </p>
        )}
      </div>

      {/* Search */}
      <div className="bg-white rounded-xl border border-gray-200 p-5">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by SKU, name or category"
            aria-label="Search the product library"
            className="flex-1 min-w-56 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <label className="flex items-center gap-2 text-xs font-semibold text-gray-600">
            Customer
            <input
              type="text"
              value={customer}
              list="library-customers"
              onChange={(e) => setCustomer(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5))}
              placeholder="SKU start"
              aria-label="Customer: the first letters of its SKUs"
              className="w-28 px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <datalist id="library-customers">
              {Object.entries(CUSTOMER_BRANDS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.name}
                </option>
              ))}
            </datalist>
          </label>
          <div className="flex gap-1" role="group" aria-label="Which products">
            {SHOWS.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={show === s.id}
                onClick={() => setShow(s.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  show === s.id
                    ? "bg-blue-600 border-blue-600 text-white"
                    : "bg-white border-gray-300 text-gray-600 hover:border-gray-400"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {customer && !prefix && (
          <p className="text-xs text-amber-700 -mt-2 mb-4">A customer is the first 2 to 5 letters of its SKUs, like WAL or KNC.</p>
        )}

        {/* Add every match */}
        {(prefix || q.trim()) && !busy && (
          <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 mb-4 text-sm text-blue-900">
            {!bulk && (
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex-1 min-w-56">
                  Want them all? Add every one of the {matchLabel}
                  {show === "sku" ? " that have a SKU" : show === "no_sku" ? " that are approved with no SKU yet" : ""} in one go.
                </span>
                <button
                  type="button"
                  onClick={countAll}
                  className="bg-white border border-blue-300 hover:border-blue-500 text-blue-700 font-semibold text-sm px-4 py-2 rounded-lg"
                >
                  Add all {prefix || "matches"}…
                </button>
              </div>
            )}
            {bulk?.phase === "counting" && (
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex-1">Finding every one of the {matchLabel}… {n(bulk.found)} so far</span>
                <button
                  type="button"
                  onClick={() => {
                    bulkRun.current++
                    setBulk(null)
                  }}
                  className="text-xs text-blue-700 underline"
                >
                  Cancel
                </button>
              </div>
            )}
            {bulk?.phase === "ready" &&
              (() => {
                const withSku = bulk.items.filter((x) => x.kind === "sku").length
                const noSku = bulk.items.length - withSku
                const noPhotoCount = bulk.items.filter((x) => !x.photo).length
                const destName = dest === "site" ? site?.name : destSet
                return (
                  <div>
                    {bulk.tooMany ? (
                      <p className="font-semibold">
                        More than {n(ADD_ALL_MAX)} {matchLabel}. Narrow it with search words or a filter, and add it in parts.
                      </p>
                    ) : bulk.items.length === 0 ? (
                      <p className="font-semibold">No {matchLabel} can go on a site.</p>
                    ) : (
                      <>
                        <p className="font-semibold">
                          {plural(bulk.items.length, "product")} found
                          {noSku > 0 ? `: ${n(withSku)} with a SKU, ${n(noSku)} approved with no SKU yet` : ""}.
                          {noPhotoCount > 0 && ` ${plural(noPhotoCount, "has", "have")} no photo.`}
                        </p>
                        <p className="text-xs mt-1 text-blue-800">
                          They go to {destName ? <strong>{destName}</strong> : "the site or set chosen above"}
                          {category ? `, all under ${categories.find((c) => c.slug === category)?.name ?? category}` : ""}.
                          Products already there are updated (name, size, category and photo); prices, descriptions and
                          minimums typed here are kept. Copying the photos takes a few minutes: keep this page open.
                        </p>
                      </>
                    )}
                    <div className="flex flex-wrap items-center gap-3 mt-3">
                      {!bulk.tooMany && bulk.items.length > 0 && (
                        <button
                          type="button"
                          onClick={addAll}
                          disabled={!destSet}
                          className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold px-5 py-2 rounded-lg"
                        >
                          Add all {n(bulk.items.length)}
                          {destName ? ` to ${destName}` : ""}
                        </button>
                      )}
                      <button type="button" onClick={() => setBulk(null)} className="text-xs text-blue-700 underline">
                        Cancel
                      </button>
                      {!destSet && !bulk.tooMany && bulk.items.length > 0 && (
                        <span className="text-xs text-amber-700">
                          {dest === "site" ? "Choose the site they go to, above." : "Name the set they go into, above."}
                        </span>
                      )}
                    </div>
                  </div>
                )
              })()}
          </div>
        )}
        {bulkError && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 text-red-700 text-sm px-4 py-3 mb-4">
            {bulkError}
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 text-red-700 text-sm px-4 py-3 mb-4">
            {error}
          </div>
        )}

        {!error && searched && !loading && items.length === 0 && (
          <p className="text-sm text-gray-500 py-8 text-center">
            {show === "no_sku"
              ? "No approved products without a SKU match. Catalog Studio shows them to this site only once marketing has approved them."
              : prefix
                ? `No ${prefix} products match. Check the customer's SKU start, or try fewer words.`
                : "No products match. Try fewer words, or part of the SKU."}
          </p>
        )}

        <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {items.map((item) => {
            const on = chosen.has(item.id)
            return (
              <li key={item.id}>
                <label
                  className={`block h-full rounded-lg border-2 cursor-pointer overflow-hidden transition-colors ${
                    on ? "border-blue-600 bg-blue-50" : "border-gray-200 hover:border-gray-400 bg-white"
                  }`}
                >
                  <div className="relative aspect-square bg-gray-100">
                    {item.photo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={`/api/master/library/thumb?u=${encodeURIComponent(item.photo)}`}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="absolute inset-0 w-full h-full object-contain"
                      />
                    ) : (
                      <span className="absolute inset-0 flex items-center justify-center text-xs text-gray-400">No photo</span>
                    )}
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => toggle(item)}
                      disabled={busy}
                      aria-label={`Choose ${item.name}`}
                      className="absolute top-2 left-2 w-4 h-4"
                    />
                  </div>
                  <div className="p-2.5">
                    <div className="text-xs font-mono text-gray-500 truncate">{item.sku ?? "No SKU yet"}</div>
                    <div className="text-sm font-semibold text-gray-900 leading-snug line-clamp-2">{item.name}</div>
                    <div className="text-xs text-gray-500 mt-0.5 truncate">
                      {[item.size, item.category].filter(Boolean).join(" · ")}
                    </div>
                    <div className="flex flex-wrap gap-1 mt-1.5 empty:hidden">
                      {item.onlyFor && (
                        <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                          Only for {titleCase(item.onlyFor)}
                        </span>
                      )}
                      {item.in_set && (
                        <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-gray-200 text-gray-700">
                          {dest === "site" ? "On this site" : "In this set"}
                        </span>
                      )}
                    </div>
                  </div>
                </label>
              </li>
            )
          })}
        </ul>

        <div className="flex items-center justify-center gap-3 mt-5 min-h-9">
          {loading && <span className="text-sm text-gray-500">Reading the library…</span>}
          {!loading && nextCursor && (
            <button
              type="button"
              onClick={() => load(nextCursor)}
              className="text-sm font-semibold text-blue-600 hover:text-blue-800 px-4 py-2 rounded-lg border border-gray-300 bg-white"
            >
              Show more
            </button>
          )}
        </div>
      </div>

      {/* What happened */}
      {(results || runError) && doneFor && (
        <div
          role="status"
          className={`rounded-xl border p-4 text-sm mt-5 ${
            runError ? "bg-red-50 border-red-200 text-red-700" : "bg-green-50 border-green-200 text-green-800"
          }`}
        >
          {runError && <p className="font-bold mb-1">{runError}</p>}
          {results && results.length > 0 && (
            <p className="font-bold">
              {[added && `${n(added)} added`, updated && `${n(updated)} updated`, skipped.length && `${n(skipped.length)} not added`]
                .filter(Boolean)
                .join(", ") || "Nothing was added"}
            </p>
          )}
          {noPhoto.length > 0 && (
            <p className="mt-1">
              Without a photo: {someNames(noPhoto.map((r) => r.name ?? resultNames.get(r.id) ?? "a product"))}. Add one under
              Products.
            </p>
          )}
          {skipped.slice(0, NAMES_SHOWN).map((r) => (
            <p key={r.id} className="mt-1">
              {resultNames.get(r.id) ?? "A product"}: {r.reason}
            </p>
          ))}
          {skipped.length > NAMES_SHOWN && <p className="mt-1">…and {plural(skipped.length - NAMES_SHOWN, "more")}.</p>}
          {added + updated > 0 &&
            (doneFor.site ? (
              <p className="mt-2">
                <Link href={`/sites/${doneFor.site.slug}/products`} target="_blank" className="font-semibold underline">
                  Open {doneFor.site.name} ↗
                </Link>
                <span className="mx-2">·</span>
                <Link href={`/master/sites/${doneFor.site.id}/edit`} className="font-semibold underline">
                  Edit the site
                </Link>
              </p>
            ) : (
              <p className="mt-2">
                The set is <code className="font-mono bg-green-100 px-1 rounded">{doneFor.set}</code>. Turn it on under
                &ldquo;Imported product sets&rdquo; in each site&apos;s edit screen.
              </p>
            ))}
        </div>
      )}

      {/* Chosen bar */}
      <div className="sticky bottom-0 -mx-8 mt-5 border-t border-gray-200 bg-white/95 backdrop-blur px-8 py-3 z-10">
        {run ? (
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-semibold text-blue-900">
                Adding products and copying photos… {n(run.done)} / {n(run.total)}
              </span>
              {run.total > BRING_IN_BATCH && (
                <button
                  type="button"
                  onClick={() => (stopRef.current = true)}
                  className="text-xs font-semibold text-gray-600 hover:text-gray-900 underline"
                >
                  Stop
                </button>
              )}
            </div>
            <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-600 transition-all"
                style={{ width: `${run.total > 0 ? (run.done / run.total) * 100 : 0}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-semibold text-gray-900">
              {chosenList.length === 0 ? "Nothing chosen yet" : `${chosenList.length} chosen`}
              {chosenList.length >= MAX_CHOSEN && <span className="font-normal text-gray-500"> (the most in one go)</span>}
            </span>
            {chosenList.length > 0 && (
              <button type="button" onClick={() => setChosen(new Map())} className="text-xs text-gray-500 hover:text-gray-900 underline">
                Clear
              </button>
            )}
            <span className="flex-1" />
            <label className="flex items-center gap-2 text-xs text-gray-600">
              Category
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm bg-white max-w-52"
              >
                <option value="">As in the library</option>
                {categories.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={bringIn}
              disabled={!destSet || chosenList.length === 0}
              className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold px-5 py-2.5 rounded-lg"
            >
              {chosenList.length > 0
                ? `Add ${chosenList.length} product${chosenList.length === 1 ? "" : "s"}`
                : "Add products"}
              {dest === "site" && site ? ` to ${site.name}` : destSet && dest === "set" ? ` to ${destSet}` : ""}
            </button>
            {!destSet && chosenList.length > 0 && (
              <span className="w-full text-xs text-amber-700 text-right">
                {dest === "site" ? "Choose the site they go to." : "Name the set they go into."}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
