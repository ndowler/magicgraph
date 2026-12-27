/**
 * Scryfall serves several renditions of every card image under the same path;
 * the database stores the `normal` full-card scan. Swapping the size segment
 * yields the widescreen art crop, which is what banners and hero backgrounds
 * want.
 */
export function artCrop(imageUrl: string | null | undefined): string | null {
  if (!imageUrl) return null;
  if (!imageUrl.includes("cards.scryfall.io")) return imageUrl;
  return imageUrl.replace("/normal/", "/art_crop/");
}
