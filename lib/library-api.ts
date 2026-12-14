// Server-only. What the two product-library routes share.

import { NextResponse } from "next/server"
import { logger } from "@/lib/logger"
import { StudioError } from "@/lib/studio-library"

/** A failed library read as the JSON both routes answer with. */
export function studioErrorResponse(e: unknown, where: string): NextResponse {
  if (e instanceof StudioError) {
    if (e.code !== "not_configured") logger.warn(`${where} refused`, { code: e.code, status: e.status })
    return NextResponse.json({ error: e.message, code: e.code }, { status: e.code === "not_configured" ? 503 : 502 })
  }
  logger.error(`${where} failed`, { error: e instanceof Error ? e.message : String(e) })
  return NextResponse.json({ error: "Something went wrong. Try again.", code: "failed" }, { status: 500 })
}
