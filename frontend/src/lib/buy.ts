/**
 * Affiliate "Buy Now" link helpers.
 *
 * Per MONETIZATION_PLAN.md, affiliate card sales are the primary revenue
 * stream: per-card buy links on every recommendation, plus a whole-deck
 * "Buy this deck" basket (the highest purchase-intent moment in the hobby).
 *
 * Links point at TCGplayer today. `withAffiliate` is the single choke point
 * for attribution, so adding Card Kingdom / Cardmarket later is a local change.
 * Set NEXT_PUBLIC_TCGPLAYER_PARTNER to your affiliate/partner code to earn
 * commission; without it the links still work, just unattributed.
 */

const PARTNER = process.env.NEXT_PUBLIC_TCGPLAYER_PARTNER?.trim();

/** `rel` for an outbound affiliate link — `sponsored` flags it to crawlers. */
export const AFFILIATE_LINK_REL = "noopener noreferrer sponsored";

function withAffiliate(url: URL): string {
  if (PARTNER) {
    url.searchParams.set("partner", PARTNER);
    url.searchParams.set("utm_campaign", "affiliate");
    url.searchParams.set("utm_medium", PARTNER);
    url.searchParams.set("utm_source", PARTNER);
  }
  return url.toString();
}

/** TCGplayer search link for a single card. */
export function buyCardUrl(cardName: string): string {
  const url = new URL("https://www.tcgplayer.com/search/magic/product");
  url.searchParams.set("q", cardName);
  url.searchParams.set("productLineName", "magic");
  return withAffiliate(url);
}

/**
 * TCGplayer mass-entry basket for a full card list (commander + 99).
 * Mass entry expects `<qty> <name>` entries joined by `||`. Commander decks
 * are singleton, so every card is quantity 1.
 */
export function buyDeckUrl(cardNames: string[]): string {
  const list = cardNames
    .filter(Boolean)
    .map((name) => `1 ${name}`)
    .join("||");
  const url = new URL("https://store.tcgplayer.com/massentry");
  url.searchParams.set("productline", "Magic");
  url.searchParams.set("c", list);
  return withAffiliate(url);
}
