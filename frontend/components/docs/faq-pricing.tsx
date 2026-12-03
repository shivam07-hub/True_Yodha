import { formatCount } from "@/lib/format"
import { MYRO_COINS_POLICY } from "@/lib/xp-policy"

const FREE_FEATURES = [
  "Your Myro Score",
  "Full 10-domain analysis",
  "Live job matches",
  "Skill practice",
  "Diary & CV versions",
]

const COIN_FEATURES = [
  "Deep per-job fit analysis",
  "Company intel & follows",
  "AI CV rewrite & restructure",
  "Refresh your matches",
]

export function FAQPricing() {
  return (
    <section className="docs-pricing" aria-labelledby="docs-pricing-title">
      <h3 id="docs-pricing-title">Free to start. Private by default.</h3>
      <div className="docs-pricing-card">
        <p className="docs-pricing-lede">
          Myro Tokens meter a shared engine: contribute signal to earn them, draw intelligence
          to spend. Every contribution sharpens the matches everyone gets.
        </p>
        <div className="docs-pricing-grid">
          <FeatureList heading="Free, always" features={FREE_FEATURES} />
          <FeatureList heading="Uses Myro Tokens" features={COIN_FEATURES} subdued />
        </div>
        <p className="docs-pricing-footnote">
          Start with {formatCount(MYRO_COINS_POLICY.welcomeBaseline)} Myro Tokens: enough to upload your CV,
          get your first list and tailor a few CVs. Earn more as you practice; top up anytime.
        </p>
      </div>
    </section>
  )
}

function FeatureList({
  heading,
  features,
  subdued = false,
}: {
  heading: string
  features: string[]
  subdued?: boolean
}) {
  return (
    <div className={subdued ? "docs-pricing-column is-subdued" : "docs-pricing-column"}>
      <h4>{heading}</h4>
      <ul>{features.map((feature) => <li key={feature}>{feature}</li>)}</ul>
    </div>
  )
}
