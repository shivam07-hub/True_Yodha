"use client"

import Link from "next/link"

import { PublicFooter } from "@/components/public/public-footer"
import { PublicTopNav } from "@/components/public/top-nav"
import { Button } from "@/components/ui/button"

export default function NotFound() {
  return (
    <div className="tm-page-canvas relative flex min-h-dvh w-full flex-col overflow-hidden">
      <PublicTopNav />
      <main className="relative z-[2] flex flex-1 flex-col items-center justify-center gap-5 px-[var(--tm-page-px)] py-[var(--tm-page-py)] text-center text-[var(--tm-text)]">
        <h1 className="text-[length:var(--tm-fs-heading)] font-semibold">
          We can&rsquo;t find that page
        </h1>
        <Button nativeButton={false} render={<Link href="/" />}>
          Back to Myro
        </Button>
      </main>
      <PublicFooter />
    </div>
  )
}
