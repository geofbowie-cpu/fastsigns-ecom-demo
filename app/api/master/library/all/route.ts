// GET /api/master/library/all?q=&show=all|sku|no_sku&prefix=&cursor=
//
// For "Add all" on Master → Import: every library product that matches the
// search, a few hundred per call (read on with `cursor`), as
// { items: [{ id, kind, name, photo }], next_cursor }. A customer (`prefix`,
// e.g. WAL) or search words are needed: never the whole library at once.

import { NextResponse } from "next/server"
import { assertMasterAuth, apiError } from "@/lib/api-helpers"
import { studioErrorResponse } from "@/lib/library-api"
import { cleanCustomer } from "@/lib/library-pick"
import { collectLibrary, type LibraryShow } from "@/lib/studio-library"

export const runtime = "nodejs"
export const maxDuration = 60

const SHOWS: LibraryShow[] = ["all", "sku", "no_sku"]

export async function GET(req: Request) {
  const unauth = await assertMasterAuth()
  if (unauth) return unauth

  const p = new URL(req.url).searchParams
  const show = (SHOWS as string[]).includes(p.get("show") ?? "") ? (p.get("show") as LibraryShow) : "all"
  const cursor = /^\d{1,7}$/.test(p.get("cursor") ?? "") ? p.get("cursor") : null
  const prefix = cleanCustomer(p.get("prefix"))
  const q = (p.get("q") ?? "").trim()
  if (!prefix && !q) return apiError("Choose a customer or type a search first.")

  try {
    const { picks, nextCursor } = await collectLibrary({ q, show, prefix, cursor })
    return NextResponse.json({
      items: picks.map((x) => ({ id: x.id, kind: x.kind, name: x.name, photo: Boolean(x.photo) })),
      next_cursor: nextCursor,
    })
  } catch (e) {
    return studioErrorResponse(e, "library.all")
  }
}
