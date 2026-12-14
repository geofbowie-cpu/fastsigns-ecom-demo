// GET /api/master/library/search?q=&show=all|sku|no_sku&prefix=&cursor=&set=
//
// One page of Catalog Studio's product library for the picker on
// Master → Import. `prefix` (optional) is a customer's SKU start (WAL, KNC…).
// `set` (optional) is the set the admin is adding to; the products that set
// already holds come back with in_set: true.

import { NextResponse } from "next/server"
import { adminClient } from "@/lib/supabase"
import { assertMasterAuth } from "@/lib/api-helpers"
import { logger } from "@/lib/logger"
import { studioErrorResponse } from "@/lib/library-api"
import { cleanCustomer, cleanSetName, studioIdOf, studioTag } from "@/lib/library-pick"
import { searchLibrary, type LibraryShow } from "@/lib/studio-library"

export const runtime = "nodejs"

const SHOWS: LibraryShow[] = ["all", "sku", "no_sku"]

export async function GET(req: Request) {
  const unauth = await assertMasterAuth()
  if (unauth) return unauth

  const p = new URL(req.url).searchParams
  const show = (SHOWS as string[]).includes(p.get("show") ?? "") ? (p.get("show") as LibraryShow) : "all"
  const cursor = /^\d{1,7}$/.test(p.get("cursor") ?? "") ? p.get("cursor") : null
  const setName = cleanSetName(p.get("set"))

  try {
    const prefix = cleanCustomer(p.get("prefix"))
    const { picks, nextCursor } = await searchLibrary({ q: p.get("q") ?? "", show, prefix, cursor })

    const inSet = new Set<string>()
    if (setName && picks.length > 0) {
      const { data, error } = await adminClient()
        .from("products")
        .select("tags")
        .eq("import_tag", setName)
        .overlaps("tags", picks.map((x) => studioTag(x.id)))
      if (error) logger.warn("library.search in_set read failed", { error: error.message })
      for (const row of data ?? []) {
        const id = studioIdOf(row.tags)
        if (id) inSet.add(id)
      }
    }

    return NextResponse.json({
      items: picks.map((x) => ({ ...x, in_set: inSet.has(x.id) })),
      next_cursor: nextCursor,
    })
  } catch (e) {
    return studioErrorResponse(e, "library.search")
  }
}
