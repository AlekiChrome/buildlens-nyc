"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

const LINKS = [
  { href: "/", label: "Explore" },
  { href: "/analytics", label: "Analytics" },
  { href: "/method", label: "Method" },
]

export function SiteHeader() {
  const pathname = usePathname()
  return (
    <header className="border-b border-[#162028] bg-[#1e2a32] text-[#f6f1e6]">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:bg-[#f6f1e6] focus:px-3 focus:py-2 focus:text-[#1c1915]"
      >
        Skip to content
      </a>
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="flex items-baseline gap-2">
          <span className="font-heading text-[1.65rem] leading-none tracking-tight">BuildLens</span>
          <span className="font-mono text-[0.68rem] tracking-[0.22em] text-[#e7a58a]">NYC</span>
        </Link>
        <nav className="flex items-center gap-1 text-sm">
          {LINKS.map((link) => {
            const active = link.href === "/" ? pathname === "/" : pathname.startsWith(link.href)
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`rounded-full px-3 py-1.5 ${active ? "bg-[#f6f1e6] text-[#1e2a32]" : "text-[#e7e0d2] hover:bg-white/10"}`}
                aria-current={active ? "page" : undefined}
              >
                {link.label}
              </Link>
            )
          })}
        </nav>
      </div>
    </header>
  )
}
