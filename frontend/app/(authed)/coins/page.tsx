import type { Metadata } from "next"
import { CoinHistoryView } from "@/components/xp/coin-history"

export const metadata: Metadata = {
  title: "Coin history | Myro",
  description: "Your Myro Coins balance and history of credits and charges.",
}

export default function CoinsPage() {
  return <CoinHistoryView />
}
