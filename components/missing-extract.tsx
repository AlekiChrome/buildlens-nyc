export function MissingExtract() {
  return (
    <main id="content" className="mx-auto max-w-2xl px-4 py-16">
      <p className="font-mono text-xs tracking-[0.16em] text-[#8d3418]">EXTRACT</p>
      <h1 className="mt-2 font-heading text-4xl text-[#1c1915]">The study extract is not on disk yet.</h1>
      <p className="mt-4 text-[#5e574c]">
        From the project root, run <code className="rounded bg-[#e7e0d2] px-1.5 py-0.5">python3 pipeline/ingest.py</code>.
        The script downloads DOB permits, BIS violations, safety violations, and complaints for eight ZIP codes,
        joins them, fits the violation model, and writes the JSON this app reads.
      </p>
    </main>
  )
}
