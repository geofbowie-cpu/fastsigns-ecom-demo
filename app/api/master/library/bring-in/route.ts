// POST /api/master/library/bring-in
//   { ids: [1..8 Studio product ids], site_id?: string, set?: string, category?: string }
//
// Brings products from Catalog Studio's library into the demo product bank.
// - site_id: they go into that site's own set ("site-{slug}"), which is turned
//   on for the site, so they show there and nowhere else.
// - set: they go into a shared set; turn it on per site in the edit screen.
// - category: file them all under this category instead of the library's own.
//
// Every product is read again from Studio by id (nothing the browser sends
// about a product is trusted), its photo is copied into our storage, and a
// product the set already holds is updated in place: name, size, category and
// photo follow the library, while price, description and minimums typed here
// are kept.

import { NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { adminClient } from "@/lib/supabase"
import { assertMasterAuth, apiError, parseBody } from "@/lib/api-helpers"
import { logger } from "@/lib/logger"
import { studioErrorResponse } from "@/lib/library-api"
import { copyLibraryPhoto } from "@/lib/library-photo"
import {
  BRING_IN_BATCH,
  categoryFor,
  chooseSlug,
  cleanSetName,
  productRow,
  slugify,
  studioIdOf,
  studioTag,
  type LibraryPick,
} from "@/lib/library-pick"
import { getLibraryPicks } from "@/lib/studio-library"

export const runtime = "nodejs"
export const maxDuration = 60

const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PHOTOS_AT_ONCE = 4

const Body = z.object({
  ids: z.array(z.string().regex(ID_RE)).min(1).max(BRING_IN_BATCH),
  site_id: z.string().regex(ID_RE).optional(),
  set: z.string().max(60).optional(),
  category: z.string().max(80).optional(),
})

type Result = {
  id: string
  name?: string
  slug?: string
  status: "added" | "updated" | "skipped"
  photo?: "copied" | "none" | "failed"
  reason?: string
}

/** Run `work` over `items`, a few at a time, keeping the order of the answers. */
async function inTurns<T, R>(items: T[], atOnce: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(atOnce, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await work(items[i])
      }
    }),
  )
  return out
}

export async function POST(req: Request) {
  const unauth = await assertMasterAuth()
  if (unauth) return unauth

  const parsed = Body.safeParse(await parseBody(req))
  if (!parsed.success) return apiError("Choose 1 to 8 products and where they should go.")
  const body = parsed.data
  const ids = Array.from(new Set(body.ids))
  const sb = adminClient()

  // ── Where they go ───────────────────────────────────────────
  let site: { id: string; slug: string; import_tags: string[] | null } | null = null
  let setName = ""
  if (body.site_id) {
    const { data, error } = await sb.from("tenants").select("id, slug, import_tags").eq("id", body.site_id).maybeSingle()
    if (error || !data) return apiError("That site could not be found.", 404)
    site = data
    setName = `site-${data.slug}`
  } else {
    setName = cleanSetName(body.set)
    if (!setName) return apiError("Name the set these products go into.")
  }

  let chosen: { slug: string; name: string } | null = null
  if (body.category) {
    const { data } = await sb.from("categories").select("slug, name").eq("slug", slugify(body.category)).maybeSingle()
    if (!data) return apiError("That category could not be found.")
    chosen = data
  }

  try {
    // ── The products, as Studio has them now ──────────────────
    const picks = await getLibraryPicks(ids)
    const results = new Map<string, Result>()
    for (const id of ids) {
      if (!picks.has(id)) {
        results.set(id, { id, status: "skipped", reason: "It is no longer in the library, or it is not approved." })
      }
    }
    const wanted = ids.map((id) => picks.get(id)).filter((p): p is LibraryPick => Boolean(p))
    if (wanted.length === 0) {
      return NextResponse.json({ set: setName, results: ids.map((id) => results.get(id)) })
    }

    // ── Slugs: a product the set already holds keeps its row ──
    const { data: held, error: heldErr } = await sb
      .from("products")
      .select("slug, tags")
      .eq("import_tag", setName)
      .overlaps("tags", wanted.map((p) => studioTag(p.id)))
    if (heldErr) throw new Error(heldErr.message)
    const mine = new Map<string, string>()
    for (const row of held ?? []) {
      const id = studioIdOf(row.tags)
      if (id) mine.set(id, row.slug)
    }
    const fresh = wanted.filter((p) => !mine.has(p.id))
    const taken = new Set<string>()
    if (fresh.length > 0) {
      const none = new Map<string, string>()
      const base = fresh.map((p) => chooseSlug(p, setName, none, new Set()))
      const candidates = Array.from(new Set(base.flatMap((b) => [b, `${b}-${slugify(setName)}`])))
      const { data: used, error: usedErr } = await sb.from("products").select("slug").in("slug", candidates)
      if (usedErr) throw new Error(usedErr.message)
      for (const row of used ?? []) taken.add(row.slug)
    }
    const slugs = new Map<string, string>()
    for (const p of wanted) {
      const slug = chooseSlug(p, setName, mine, taken)
      slugs.set(p.id, slug)
      taken.add(slug)
    }

    // ── Categories: make the ones the bank does not have yet ──
    const cats = new Map<string, { slug: string; name: string }>()
    for (const p of wanted) {
      const c = categoryFor(p, chosen)
      cats.set(c.slug, c)
    }
    if (!chosen) {
      const { data: have } = await sb.from("categories").select("slug").in("slug", Array.from(cats.keys()))
      const known = new Set((have ?? []).map((r) => r.slug))
      const missing = Array.from(cats.values()).filter((c) => !known.has(c.slug))
      if (missing.length > 0) {
        const { error } = await sb
          .from("categories")
          .upsert(missing.map((c) => ({ ...c, icon: "📦", description: "" })), { onConflict: "slug", ignoreDuplicates: true })
        if (error) throw new Error(error.message)
      }
    }

    // ── Photos, a few at a time ───────────────────────────────
    const photos = await inTurns(wanted, PHOTOS_AT_ONCE, async (p) => {
      if (!p.photo) return { state: "none" as const, url: null }
      try {
        return { state: "copied" as const, url: await copyLibraryPhoto(p.photo, setName, slugs.get(p.id)!) }
      } catch (e) {
        logger.warn("library.photo failed", { id: p.id, error: e instanceof Error ? e.message : String(e) })
        return { state: "failed" as const, url: null }
      }
    })

    // ── Write. A product whose photo did not copy keeps the one it has ──
    const withPhoto: Record<string, unknown>[] = []
    const without: Record<string, unknown>[] = []
    wanted.forEach((p, i) => {
      const row = productRow(p, slugs.get(p.id)!, setName, categoryFor(p, chosen).slug)
      if (photos[i].url) withPhoto.push({ ...row, image_url: photos[i].url })
      else without.push(row)
    })
    for (const rows of [withPhoto, without]) {
      if (rows.length === 0) continue
      const { error } = await sb.from("products").upsert(rows, { onConflict: "slug", ignoreDuplicates: false })
      if (error) throw new Error(error.message)
    }
    wanted.forEach((p, i) => {
      results.set(p.id, {
        id: p.id,
        name: p.name,
        slug: slugs.get(p.id),
        status: mine.has(p.id) ? "updated" : "added",
        photo: photos[i].state,
      })
    })

    // ── A site's own set is turned on for that site ───────────
    if (site && !(site.import_tags ?? []).includes(setName)) {
      const { error } = await sb
        .from("tenants")
        .update({ import_tags: [...(site.import_tags ?? []), setName] })
        .eq("id", site.id)
      if (error) throw new Error(error.message)
    }
    if (site) {
      revalidatePath(`/master/sites/${site.id}/edit`)
      revalidatePath(`/sites/${site.slug}`, "layout")
      revalidatePath(`/${site.slug}`, "layout")
    }

    logger.info("library.bring_in", {
      set: setName,
      site: site?.slug ?? null,
      added: wanted.filter((p) => !mine.has(p.id)).length,
      updated: mine.size,
      skipped: ids.length - wanted.length,
      photos_failed: photos.filter((x) => x.state === "failed").length,
    })
    return NextResponse.json({ set: setName, results: ids.map((id) => results.get(id)) })
  } catch (e) {
    return studioErrorResponse(e, "library.bring_in")
  }
}
