// Server-only. Reads Catalog Studio's product library as a signed-in Studio
// user, the same way Studio's own pages and its RUKH link do: a Supabase
// session for one Studio account, then Studio's API with that bearer token.
// Studio decides what the account may see; nothing here writes to Studio.
//
// Env: STUDIO_URL (Studio's address), STUDIO_EMAIL and STUDIO_PASSWORD (the
// Studio account this app reads as). NEVER import this from a client component.

import { logger } from "@/lib/logger"
import { RUKH_PHOTO_RE, customerBrand, toPick, type LibraryPick, type StudioItem } from "@/lib/library-pick"

export type StudioErrorCode = "not_configured" | "sign_in" | "refused" | "unreachable" | "bad_answer"

/** A read that did not happen. `message` is ours and safe to show an admin. */
export class StudioError extends Error {
  constructor(
    public code: StudioErrorCode,
    message: string,
    public status = 0,
  ) {
    super(message)
  }
}

type Session = {
  token: string
  expiresAt: number
  /** Where Studio's own photo copies are served from (its Supabase), or null for a local Studio. */
  storageOrigin: string | null
}

const TIMEOUT_MS = 20_000
const REFRESH_BEFORE_MS = 60_000
export const PHOTO_MAX_BYTES = 25 * 1024 * 1024
export const SEARCH_PAGE = 24
export const DETAILS_MAX = 100

let session: Session | null = null
let signingIn: Promise<Session> | null = null

function settings() {
  return {
    base: (process.env.STUDIO_URL ?? "").trim().replace(/\/+$/, ""),
    email: (process.env.STUDIO_EMAIL ?? "").trim(),
    password: process.env.STUDIO_PASSWORD ?? "",
  }
}

function isLocalHost(url: string): boolean {
  try {
    const h = new URL(url).hostname
    return h === "localhost" || h === "127.0.0.1" || h === "[::1]"
  } catch {
    return false
  }
}

/** True when the address is set and, for anything but a local Studio, the account is too. */
export function studioConfigured(): boolean {
  const { base, email, password } = settings()
  if (!/^https?:\/\//.test(base)) return false
  return isLocalHost(base) || Boolean(email && password)
}

type Json = Record<string, unknown>

async function readJson(url: string, init: RequestInit): Promise<{ status: number; body: Json | null }> {
  let res: Response
  try {
    res = await fetch(url, { ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch {
    throw new StudioError("unreachable", "Catalog Studio could not be reached. Try again in a minute.")
  }
  let body: Json | null = null
  try {
    const parsed: unknown = await res.json()
    body = parsed && typeof parsed === "object" ? (parsed as Json) : null
  } catch {
    if (res.ok) throw new StudioError("bad_answer", "Catalog Studio sent an answer this page could not read.")
  }
  return { status: res.status, body }
}

async function signIn(): Promise<Session> {
  const { base, email, password } = settings()
  if (!studioConfigured()) {
    throw new StudioError("not_configured", "The product library is not connected yet.")
  }
  const cfg = await readJson(`${base}/api/config`, { method: "GET" })
  const supabaseUrl = String(cfg.body?.supabaseUrl ?? "").replace(/\/+$/, "")
  const anon = String(cfg.body?.supabaseAnonKey ?? "")
  if (cfg.status !== 200) {
    throw new StudioError("unreachable", "Catalog Studio could not be reached. Try again in a minute.", cfg.status)
  }
  if (!supabaseUrl) {
    // A Studio run on this machine without sign-in (development only).
    if (!isLocalHost(base)) throw new StudioError("bad_answer", "Catalog Studio did not say where to sign in.")
    return { token: "", expiresAt: Number.MAX_SAFE_INTEGER, storageOrigin: null }
  }
  // The password only ever goes to a Supabase address over https (or, for a
  // Studio run on this machine, to this machine).
  let trusted = false
  try {
    const u = new URL(supabaseUrl)
    trusted =
      (u.protocol === "https:" && u.hostname.endsWith(".supabase.co")) || (isLocalHost(base) && isLocalHost(supabaseUrl))
  } catch {
    trusted = false
  }
  if (!trusted || !anon) {
    throw new StudioError("bad_answer", "Catalog Studio did not say where to sign in.")
  }
  if (!email || !password) {
    throw new StudioError("not_configured", "The product library is not connected yet.")
  }
  const got = await readJson(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anon, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  })
  const token = got.body?.access_token
  const expiresIn = Number(got.body?.expires_in)
  if (got.status !== 200 || typeof token !== "string" || !token) {
    logger.error("studio.sign_in failed", { status: got.status })
    throw new StudioError(
      "sign_in",
      "The product library's Catalog Studio sign-in was refused. Check the account this site reads with.",
      got.status,
    )
  }
  const ttl = expiresIn > 0 ? expiresIn : 3600
  return { token, expiresAt: Date.now() + ttl * 1000, storageOrigin: new URL(supabaseUrl).origin }
}

async function getSession(): Promise<Session> {
  if (session && session.expiresAt - Date.now() > REFRESH_BEFORE_MS) return session
  if (!signingIn) {
    signingIn = signIn()
      .then((s) => (session = s))
      .finally(() => {
        signingIn = null
      })
  }
  return signingIn
}

/** Studio's refusals, in words an admin can act on. */
function refusal(status: number, body: Json | null): StudioError {
  const err = body?.error && typeof body.error === "object" ? (body.error as Json) : null
  const code = String(err?.code ?? body?.detail ?? "")
  if (status === 403 && code === "pending_approval") {
    return new StudioError("refused", "The Catalog Studio account this site reads with is still waiting for approval.", status)
  }
  if (status === 403) {
    return new StudioError("refused", "The Catalog Studio account this site reads with is not allowed in.", status)
  }
  if (status >= 500) return new StudioError("unreachable", "Catalog Studio could not answer. Try again in a minute.", status)
  return new StudioError("refused", "Catalog Studio refused that request.", status)
}

async function studio(path: string, init: { method: "GET" | "POST"; body?: unknown }): Promise<Json | null> {
  const { base } = settings()
  for (let attempt = 0; ; attempt++) {
    const s = await getSession()
    const headers: Record<string, string> = {}
    if (s.token) headers.Authorization = `Bearer ${s.token}`
    if (init.body !== undefined) headers["Content-Type"] = "application/json"
    const got = await readJson(base + path, {
      method: init.method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    })
    if (got.status === 200) return got.body
    if (got.status === 401 && attempt === 0) {
      session = null // the session ended early: sign in once more
      continue
    }
    throw refusal(got.status, got.body)
  }
}

function resolver(): (url: string) => string {
  const { base } = settings()
  return (url) => (url.startsWith("/") ? base + url : url)
}

export type LibraryShow = "all" | "sku" | "no_sku"

export type LibraryQuery = {
  q?: string
  show?: LibraryShow
  /** A customer's SKU start (WAL, KNC…), already cleaned with cleanCustomer. */
  prefix?: string
}

/** Studio's ?query for one page of the library. */
function libraryParams(opts: LibraryQuery, limit: number, order: "name" | "sku", cursor: string | null) {
  const p = new URLSearchParams({ limit: String(limit), order })
  const q = (opts.q ?? "").trim().slice(0, 80)
  if (q) p.set("q", q)
  if (opts.show === "sku") p.set("status", "active")
  if (opts.show === "no_sku") p.set("status", "proposed")
  if (opts.prefix) {
    p.set("prefix", opts.prefix)
    // A Studio customer brand: its approved no-SKU products too ("Only for Walmart").
    const brand = customerBrand(opts.prefix)
    if (brand) p.set("brand", brand)
  }
  if (cursor) p.set("cursor", cursor)
  return p
}

async function libraryPage(opts: LibraryQuery, limit: number, order: "name" | "sku", cursor: string | null) {
  const got = await studio(`/api/v2/library?${libraryParams(opts, limit, order, cursor)}`, { method: "GET" })
  const items: StudioItem[] = Array.isArray(got?.items) ? (got.items as StudioItem[]) : []
  const next = typeof got?.next_cursor === "string" && got.next_cursor ? got.next_cursor : null
  return { items, next }
}

/**
 * One page of the library for the picker. Studio searches word by word in the
 * SKU, the name and the category. Items a site may not show (see pickKind) are
 * dropped here, so a page can come back short; `nextCursor` is null at the end.
 */
export async function searchLibrary(
  opts: LibraryQuery & { cursor?: string | null },
): Promise<{ picks: LibraryPick[]; nextCursor: string | null }> {
  const resolve = resolver()
  const picks: LibraryPick[] = []
  let cursor = opts.cursor ?? null
  // A page of nothing but products a site may not show is skipped, a few at most.
  for (let page = 0; page < 4; page++) {
    const { items, next } = await libraryPage(opts, SEARCH_PAGE, "name", cursor)
    for (const it of items) {
      const pick = toPick(it, resolve)
      if (pick) picks.push(pick)
    }
    cursor = next
    if (picks.length > 0 || !cursor) break
  }
  return { picks, nextCursor: cursor }
}

/** Studio's largest page, and how many of them one "Add all" call reads. */
const COLLECT_PAGE = 100
const COLLECT_PAGES = 5

/**
 * Every product that matches, for "Add all": up to COLLECT_PAGES pages of
 * Studio's library per call, in SKU order, with `nextCursor` to read on from
 * (null at the end). Only what a site may show (pickKind) comes back.
 */
export async function collectLibrary(
  opts: LibraryQuery & { cursor?: string | null },
): Promise<{ picks: LibraryPick[]; nextCursor: string | null }> {
  const resolve = resolver()
  const picks: LibraryPick[] = []
  let cursor = opts.cursor ?? null
  for (let page = 0; page < COLLECT_PAGES; page++) {
    const { items, next } = await libraryPage(opts, COLLECT_PAGE, "sku", cursor)
    for (const it of items) {
      const pick = toPick(it, resolve)
      if (pick) picks.push(pick)
    }
    cursor = next
    if (!cursor) break
  }
  return { picks, nextCursor: cursor }
}

/** The chosen products, read again from Studio by id. Ids Studio does not show are left out. */
export async function getLibraryPicks(ids: string[]): Promise<Map<string, LibraryPick>> {
  const out = new Map<string, LibraryPick>()
  if (ids.length === 0) return out
  const resolve = resolver()
  const got = await studio("/api/v2/library/details", { method: "POST", body: { ids: ids.slice(0, DETAILS_MAX) } })
  const items = got?.items && typeof got.items === "object" ? (got.items as Record<string, StudioItem>) : {}
  for (const id of ids) {
    const pick = items[id] ? toPick(items[id], resolve) : null
    if (pick) out.set(id, pick)
  }
  return out
}

/**
 * A photo may only be read from RUKH's product photos, from Studio's own
 * storage (a signed link), or from a local Studio's media path.
 */
async function photoAllowed(url: string): Promise<boolean> {
  if (RUKH_PHOTO_RE.test(url)) return true
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  const s = await getSession()
  if (s.storageOrigin) return u.origin === s.storageOrigin && u.pathname.startsWith("/storage/v1/object/sign/")
  const { base } = settings()
  return isLocalHost(base) && u.origin === new URL(base).origin && u.pathname.startsWith("/m/")
}

/** The bytes of a library photo, or a StudioError saying why not. */
export async function readLibraryPhoto(url: string): Promise<Buffer> {
  if (!(await photoAllowed(url))) throw new StudioError("refused", "That photo is not a library photo.")
  let res: Response
  try {
    res = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch {
    throw new StudioError("unreachable", "The photo could not be read.")
  }
  if (!res.ok) throw new StudioError("unreachable", "The photo could not be read.", res.status)
  if (Number(res.headers.get("content-length") ?? 0) > PHOTO_MAX_BYTES) {
    throw new StudioError("refused", "The photo is too large.")
  }
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.byteLength === 0 || buf.byteLength > PHOTO_MAX_BYTES) {
    throw new StudioError("refused", buf.byteLength ? "The photo is too large." : "The photo is empty.")
  }
  return buf
}
