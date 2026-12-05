import type { Metadata } from "next"
import type { ReactNode } from "react"
import { Fraunces, Geist_Mono, Public_Sans } from "next/font/google"

import { TooltipProvider } from "@/components/ui/tooltip"
import "./globals.css"

const sans = Public_Sans({
  subsets: ["latin"],
  variable: "--font-public",
})

const heading = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
})

const mono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
})

export const metadata: Metadata = {
  title: {
    default: "BuildLens NYC",
    template: "%s",
  },
  description:
    "Construction permits, DOB violations, and a transparent delay signal for a study area of New York City.",
}

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className={`${sans.variable} ${heading.variable} ${mono.variable}`}>
      <body className="antialiased">
        <TooltipProvider>{children}</TooltipProvider>
      </body>
    </html>
  )
}
