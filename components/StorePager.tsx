// Previous / Page 2 of 22 / Next, for a storefront list in pages
// (lib/storefront-paging.ts). Nothing shows for a list of one page.

import Link from "next/link"

export default function StorePager({
  page,
  pages,
  hrefFor,
  className = "",
}: {
  page: number
  pages: number
  hrefFor: (page: number) => string
  className?: string
}) {
  if (pages <= 1) return null
  const link = "px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-gray-800 hover:border-gray-500 font-semibold"
  const off = "px-3 py-1.5 rounded-lg border border-gray-200 text-gray-300"
  return (
    <nav aria-label="Pages" className={`flex items-center justify-center gap-3 text-sm ${className}`}>
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} className={link} rel="prev">
          ← Previous
        </Link>
      ) : (
        <span className={off}>← Previous</span>
      )}
      <span className="text-gray-600">
        Page {page} of {pages}
      </span>
      {page < pages ? (
        <Link href={hrefFor(page + 1)} className={link} rel="next">
          Next →
        </Link>
      ) : (
        <span className={off}>Next →</span>
      )}
    </nav>
  )
}
