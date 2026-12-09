"use client"

import { createContext, useCallback, useContext, useState } from "react"

/* ══════════════════════════════════════════════════════════════════════════
   MobileUIProvider — the Practice sheet trigger (top-bar bolt), held once in
   the shell so the bar and the profile can open it. The snackbar it also held
   went with the phone's Jobs and Collections surfaces (#73 H5): the phone uses
   One Home's own undo and skip-reason prompts now.
   ══════════════════════════════════════════════════════════════════════════ */

interface MobileUICtx {
  openPractice: () => void
  closePractice: () => void
  practiceOpen: boolean
}

const Ctx = createContext<MobileUICtx | null>(null)

export function useMobileUI(): MobileUICtx {
  const v = useContext(Ctx)
  if (!v) throw new Error("useMobileUI must be used inside <MobileUIProvider>")
  return v
}

export function MobileUIProvider({ children }: { children: React.ReactNode }) {
  const [practiceOpen, setPracticeOpen] = useState(false)
  const openPractice = useCallback(() => setPracticeOpen(true), [])
  const closePractice = useCallback(() => setPracticeOpen(false), [])

  return (
    <Ctx.Provider value={{ openPractice, closePractice, practiceOpen }}>
      {children}
    </Ctx.Provider>
  )
}
