/**
 * Scryfall printings lookup.
 *
 * The deck database stores a single canonical scan per card. To browse the
 * alternative art a card has been printed with, we ask Scryfall's public API
 * for every printing that shares the card's `oracle_id`. Scryfall's API is
 * CORS-enabled and serves images from the same `cards.scryfall.io` host the
 * app already renders, so this runs straight from the browser.
 */

export interface CardPrint {
  /** Scryfall print id — stable per printing, used as a React key. */
  id: string;
  set: string;
  setName: string;
  collectorNumber: string;
  artist: string | null;
  imageUrl: string | null;
  releasedAt: string | null;
}

interface ScryfallImageUris {
  normal?: string;
  large?: string;
}

interface ScryfallCard {
  id: string;
  set: string;
  set_name: string;
  collector_number: string;
  artist?: string | null;
  released_at?: string | null;
  image_uris?: ScryfallImageUris;
  card_faces?: { image_uris?: ScryfallImageUris }[];
}

function faceImage(card: ScryfallCard): string | null {
  const uris = card.image_uris ?? card.card_faces?.[0]?.image_uris;
  return uris?.normal ?? uris?.large ?? null;
}

function toPrint(card: ScryfallCard): CardPrint {
  return {
    id: card.id,
    set: card.set,
    setName: card.set_name,
    collectorNumber: card.collector_number,
    artist: card.artist ?? null,
    releasedAt: card.released_at ?? null,
    imageUrl: faceImage(card),
  };
}

/**
 * Fetch every printing of a card by its oracle id, newest first. Returns an
 * empty array when Scryfall knows no printings (404) so callers can fall back
 * to the stored art without special-casing errors.
 */
export async function fetchCardPrints(oracleId: string): Promise<CardPrint[]> {
  const query = `oracleid:${oracleId} unique:prints`;
  const url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(
    query,
  )}&unique=prints&order=released&dir=desc`;

  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`Scryfall responded ${res.status}`);

  const body = (await res.json()) as { data?: ScryfallCard[] };
  return (body.data ?? []).map(toPrint).filter((p) => p.imageUrl !== null);
}
