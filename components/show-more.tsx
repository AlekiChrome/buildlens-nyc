"use client"

import { Children, useState, type ReactNode } from "react"

/**
 * Shows the first `initial` children and a button for the rest.
 * Use inside a <ul>/<ol> (as="list") or a <tbody> (as="rows").
 */
export function ShowMore({
  children,
  initial,
  noun,
  one,
  as = "list",
  colSpan = 1,
}: {
  children: ReactNode
  initial: number
  noun: string
  /** Singular form, for "Show 1 more …". */
  one: string
  as?: "list" | "rows"
  colSpan?: number
}) {
  const [open, setOpen] = useState(false)
  const items = Children.toArray(children)
  const hidden = items.length - initial
  const shown = open || hidden <= 0 ? items : items.slice(0, initial)
  const button =
    hidden > 0 ? (
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="rounded-full px-3 py-1 text-sm font-medium text-[#0f6b64] ring-1 ring-[#d9d1c3] hover:bg-white"
      >
        {open ? `Show fewer ${noun}` : `Show ${hidden} more ${hidden === 1 ? one : noun}`}
      </button>
    ) : null

  if (as === "rows") {
    return (
      <>
        {shown}
        {button ? (
          <tr>
            <td colSpan={colSpan} className="px-3 py-2">
              {button}
            </td>
          </tr>
        ) : null}
      </>
    )
  }
  return (
    <>
      {shown}
      {button ? <li className="list-none pt-1">{button}</li> : null}
    </>
  )
}
