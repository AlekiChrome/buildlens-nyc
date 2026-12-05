import Link from "next/link"

import { SiteHeader } from "@/components/site-header"

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-xl px-4 py-16">
        <h1 className="font-heading text-4xl text-[#1c1915]">That building is not in the extract.</h1>
        <p className="mt-3 text-[#5e574c]">
          The study covers eight ZIP codes. Search from the explore page with an address, a BIN, or a BBL that
          appears in the permit file.
        </p>
        <Link href="/" className="mt-4 inline-block text-[#0f6b64] hover:underline">
          Back to explore
        </Link>
      </main>
    </>
  )
}
