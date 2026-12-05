import type { Meta } from "@/lib/types"
import { formatDate } from "@/lib/format"

export function SiteFooter({ meta }: { meta: Meta | null }) {
  return (
    <footer className="mt-16 border-t border-[#d9d1c3]">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-8 text-sm text-[#5e574c] sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-heading text-lg text-[#1c1915]">BuildLens NYC</p>
          <p className="max-w-xl">
            A study extract of Department of Buildings filings. The delay signal and the model describe
            patterns in that extract. They are not a finding that work is unsafe.
          </p>
        </div>
        <p className="font-mono text-xs">
          {meta
            ? `Snapshot ${formatDate(meta.asOf.permits)} · permits through the extract`
            : "Extract not loaded"}
        </p>
      </div>
    </footer>
  )
}
