// Server-only. Copies a library product's photo into this app's own storage,
// sized for the web. Studio keeps print-size originals in private storage (its
// links expire within the hour), so a site needs its own copy.

import { createHash } from "crypto"
import sharp from "sharp"
import { adminClient } from "@/lib/supabase"
import { readLibraryPhoto } from "@/lib/studio-library"

const BUCKET = "tenant-assets"
const MAX_EDGE = 1600
const MAX_PIXELS = 120_000_000

/**
 * Read the photo, fit it inside 1600 px (never enlarged), store it as WebP
 * and answer its public address. The file is named after its own content, so
 * bringing the same product in again writes over the same file.
 */
export async function copyLibraryPhoto(url: string, setName: string, slug: string): Promise<string> {
  const original = await readLibraryPhoto(url)
  const webp = await sharp(original, { limitInputPixels: MAX_PIXELS })
    .rotate()
    .resize(MAX_EDGE, MAX_EDGE, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 84 })
    .toBuffer()
  const hash = createHash("sha256").update(webp).digest("hex").slice(0, 12)
  const key = `_imports/${setName}/${slug}-${hash}.webp`
  const sb = adminClient()
  const { error } = await sb.storage.from(BUCKET).upload(key, webp, {
    contentType: "image/webp",
    upsert: true,
    cacheControl: "31536000, immutable",
  })
  if (error) throw new Error(error.message)
  return sb.storage.from(BUCKET).getPublicUrl(key).data.publicUrl
}
