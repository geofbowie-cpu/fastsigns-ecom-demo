export const dynamic = "force-dynamic"

import { getAllCategories, listImportTags } from "@/lib/products-db"
import { listTenants } from "@/lib/tenant"
import { studioConfigured } from "@/lib/studio-library"
import ImportTabs from "./ImportTabs"

// Master → Import: two ways to put products in the bank. "Product library"
// picks from Catalog Studio's library (RUKH's finished products, plus the
// approved ones with no SKU yet); "CSV upload" is the original importer.
export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; site?: string }>
}) {
  const { tab, site } = await searchParams
  const [tenants, sets, categories] = await Promise.all([listTenants(), listImportTags(), getAllCategories()])

  return (
    <ImportTabs
      initialTab={tab === "csv" ? "csv" : "library"}
      libraryReady={studioConfigured()}
      sites={tenants
        .filter((t) => !t.archived)
        .map((t) => ({ id: t.id, slug: t.slug, name: t.name, status: t.status }))
        .sort((a, b) => a.name.localeCompare(b.name))}
      initialSite={site ?? null}
      sharedSets={sets.filter((s) => !s.startsWith("site-"))}
      categories={categories.map((c) => ({ slug: c.slug, name: c.name })).sort((a, b) => a.name.localeCompare(b.name))}
    />
  )
}
