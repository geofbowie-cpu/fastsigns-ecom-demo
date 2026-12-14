"use client"

import { useState } from "react"
import Link from "next/link"
import CsvImport from "./CsvImport"
import LibraryPicker, { type PickerCategory, type PickerSite } from "./LibraryPicker"

type Tab = "library" | "csv"

const TABS: { id: Tab; label: string }[] = [
  { id: "library", label: "Product library" },
  { id: "csv", label: "CSV upload" },
]

export default function ImportTabs({
  initialTab,
  libraryReady,
  sites,
  initialSite,
  sharedSets,
  categories,
}: {
  initialTab: Tab
  libraryReady: boolean
  sites: PickerSite[]
  initialSite: string | null
  sharedSets: string[]
  categories: PickerCategory[]
}) {
  const [tab, setTab] = useState<Tab>(initialTab)

  return (
    <div>
      <div className="mb-5">
        <Link href="/master" className="text-xs text-gray-500 hover:text-gray-900 mb-1 inline-flex items-center gap-1">
          ← All sites
        </Link>
        <h1 className="text-2xl font-black text-gray-900">Import products</h1>
      </div>

      <div role="tablist" aria-label="How to import" className="flex gap-1 border-b border-gray-200 mb-6">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 text-sm font-semibold -mb-px border-b-2 transition-colors ${
              tab === t.id
                ? "border-blue-600 text-blue-700"
                : "border-transparent text-gray-500 hover:text-gray-900"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "library" ? (
        <LibraryPicker
          ready={libraryReady}
          sites={sites}
          initialSite={initialSite}
          sharedSets={sharedSets}
          categories={categories}
        />
      ) : (
        <CsvImport />
      )}
    </div>
  )
}
