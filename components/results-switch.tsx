"use client"

import { useState, type ReactNode } from "react"

/** On phones, show the results as a list or a map. On large screens, both side by side. */
export function ResultsSwitch({ list, map }: { list: ReactNode; map: ReactNode }) {
  const [view, setView] = useState<"list" | "map">("list")
  return (
    <>
      <div
        role="group"
        aria-label="Show results as"
        className="mt-5 flex w-fit rounded-full bg-[#faf7f0] p-1 ring-1 ring-[#d9d1c3] lg:hidden"
      >
        {(["list", "map"] as const).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={view === option}
            onClick={() => setView(option)}
            className={`rounded-full px-5 py-1.5 text-sm font-medium ${
              view === option ? "bg-[#1e2a32] text-[#f6f1e6]" : "text-[#1c1915] hover:bg-white"
            }`}
          >
            {option === "list" ? "List" : "Map"}
          </button>
        ))}
      </div>
      <div className="mt-3 grid gap-4 lg:mt-5 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start">
        <section className={view === "list" ? "" : "max-lg:hidden"}>{list}</section>
        <div className={`lg:sticky lg:top-4 ${view === "map" ? "" : "max-lg:hidden"}`}>{map}</div>
      </div>
    </>
  )
}
