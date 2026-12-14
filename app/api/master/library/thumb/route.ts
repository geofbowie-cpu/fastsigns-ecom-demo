// GET /api/master/library/thumb?u=<library photo address>
//
// A small preview of a library photo for the picker grid. Studio keeps photos
// at print size (a no-SKU product's can be 10 MB or more), so the grid shows
// a 480 px copy made here instead. Only library photo addresses are read
// (see readLibraryPhoto).

import { NextResponse } from "next/server"
import sharp from "sharp"
import { isMasterAuthed } from "@/lib/master-auth"
import { readLibraryPhoto, StudioError } from "@/lib/studio-library"

export const runtime = "nodejs"

export async function GET(req: Request) {
  if (!(await isMasterAuthed())) return new NextResponse("sign in first", { status: 401 })
  const u = new URL(req.url).searchParams.get("u") ?? ""
  if (!u || u.length > 2000) return new NextResponse("no photo", { status: 400 })
  try {
    const original = await readLibraryPhoto(u)
    const small = await sharp(original, { limitInputPixels: 120_000_000 })
      .rotate()
      .resize(480, 480, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer()
    return new NextResponse(new Uint8Array(small), {
      headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=3600" },
    })
  } catch (e) {
    const status = e instanceof StudioError && e.code === "refused" ? 403 : 502
    return new NextResponse("no preview", { status })
  }
}
