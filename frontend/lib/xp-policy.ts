// A copy of the backend's numbers for display. backend/tests/test_ai_prices.py
// fails when any number below drifts from xp_policy.AI_PRICES, public.welcome_coins()
// or billing_catalogue (packCoins: ₹199, fullPackCoins: ₹599).
export const MYRO_COINS_POLICY = {
  welcomeBaseline: 1000,
  linkedInProfile: 50,
  // Following a company is FREE — the 10 compare-slot cap is the only limit.
  followedCompanyLimit: 10,
  // One job's pass: tailoring, rewrites, outreach, filing answers, prep and
  // Mentor on that job (DECISIONS ENG8).
  jobPassCost: 100,
  // Coins in the ₹199 Apply Pack, and three times that in the ₹599 pack.
  packCoins: 1500,
  fullPackCoins: 4500,
  // Metered silently per job judged (#68 P4, floor 0).
  judgeJobCost: 1,
  // Recomputing job matches after replacing a Main CV (#363, floor 0).
  cvReplaceMatchCost: 50,
  verifiedInviteReward: 100,
  addJobReward: 20,
} as const

/** How many jobs a coin amount pays for, for offer copy: one pass each. */
export function jobsFor(coins: number): number {
  return Math.floor(coins / MYRO_COINS_POLICY.jobPassCost)
}

export const XP_EARN_ACTIONS = [
  {
    title: "Clear a skill level",
    detail: "Pass an upskilling set (8/10 or better) to bank Myro Coins and raise your level.",
    amount: "+20 / +30 / +50 Myro Coins",
    meta: "first clear per level",
    status: "live",
  },
  {
    title: "Add your LinkedIn",
    detail: "Connect your public profile so applications and CV work have a stronger identity signal.",
    amount: `+${MYRO_COINS_POLICY.linkedInProfile} Myro Coins`,
    meta: "once",
    status: "live",
  },
  {
    title: "Join Myro",
    detail: "A welcome gift when your account is made.",
    amount: `+${MYRO_COINS_POLICY.welcomeBaseline} Myro Coins`,
    meta: "once",
    status: "live",
  },
  {
    title: "Save a job",
    detail: "Add a job to your collection — paste it, or upload the posting as a PDF, Word doc, or screenshot.",
    amount: `+${MYRO_COINS_POLICY.addJobReward} Myro Coins`,
    meta: "per job",
    status: "live",
  },
  {
    title: "Share with a friend",
    detail: "A verified invite should reward the work of bringing another job seeker in.",
    amount: `+${MYRO_COINS_POLICY.verifiedInviteReward} Myro Coins`,
    meta: "planned",
    status: "planned",
  },
] as const

export const XP_SPEND_ACTIONS = [
  {
    title: "Work on a job",
    detail: "Tailor your CV for it, rewrite lines, draft outreach and form answers, prep, and ask Mentor about it.",
    amount: `-${MYRO_COINS_POLICY.jobPassCost} Myro Coins per job`,
  },
  {
    title: "Judge a job",
    detail: "Reading a role against your CV — in your feed, on open, or in Myro Search. Pauses at 0.",
    amount: `-${MYRO_COINS_POLICY.judgeJobCost} Myro Coin per job`,
  },
] as const
