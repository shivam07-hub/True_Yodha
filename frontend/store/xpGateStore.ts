import { create } from "zustand"

interface XPGateState {
  open: boolean
  cost: number
  /** The balance the server answered with; null when the client checked first. */
  balance: number | null
  action: string
  openGate: (params: { cost: number; balance: number | null; action: string }) => void
  closeGate: () => void
}

/**
 * Singleton store backing the one coin-shortfall dialog (<XPGateModal/>).
 * `lib/coin-shortfall.ts` opens it from every paid action that runs out.
 */
export const useXPGateStore = create<XPGateState>((set) => ({
  open: false,
  cost: 0,
  balance: null,
  action: "",
  openGate: ({ cost, balance, action }) => set({ open: true, cost, balance, action }),
  closeGate: () => set({ open: false }),
}))
