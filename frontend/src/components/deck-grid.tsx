"use client";

import type { DeckCard } from "@/lib/types";
import { CardTile } from "@/components/card-tile";
import {
  Swords,
  Sprout,
  BookOpen,
  Bomb,
  Shield,
  Mountain,
  Sparkles,
  Cog,
  Zap,
  Wand2,
  User,
  Package,
  Plus,
  type LucideIcon,
} from "lucide-react";

interface DeckGridProps {
  cards: DeckCard[];
  onCardClick?: (card: DeckCard) => void;
  /** When provided, each category header shows a quick "add to this category" button. */
  onAddCard?: (category: string) => void;
  animate?: boolean;
}

export const CATEGORY_ORDER = [
  "Creatures",
  "Ramp",
  "Draw",
  "Removal",
  "Interaction",
  "Lands",
  "Enchantments",
  "Artifacts",
  "Instants",
  "Sorceries",
  "Planeswalkers",
  "Other",
];

const CATEGORY_ICON: Record<string, LucideIcon> = {
  Creatures: Swords,
  Ramp: Sprout,
  Draw: BookOpen,
  Removal: Bomb,
  Interaction: Shield,
  Lands: Mountain,
  Enchantments: Sparkles,
  Artifacts: Cog,
  Instants: Zap,
  Sorceries: Wand2,
  Planeswalkers: User,
};

export function DeckGrid({
  cards,
  onCardClick,
  onAddCard,
  animate = false,
}: DeckGridProps) {
  const grouped = cards.reduce<Record<string, DeckCard[]>>((acc, card) => {
    const cat = card.slot_category || "Other";
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(card);
    return acc;
  }, {});

  const sortedCategories = Object.keys(grouped).sort((a, b) => {
    const ai = CATEGORY_ORDER.indexOf(a);
    const bi = CATEGORY_ORDER.indexOf(b);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });

  let globalIndex = 0;

  return (
    <div className="space-y-10">
      {sortedCategories.map((category) => {
        const group = grouped[category].sort((a, b) => b.score - a.score);
        const Icon = CATEGORY_ICON[category] ?? Package;

        return (
          <section key={category}>
            <div className="mb-4 flex items-center gap-3">
              <Icon
                className="h-3.5 w-3.5 text-rune/90"
                strokeWidth={1.5}
                aria-hidden
              />
              <h2 className="chapter-title m-0">{category}</h2>
              <span className="font-mono text-[11px] text-muted-foreground/80 tabular-nums">
                {String(group.length).padStart(2, "0")}
              </span>
              <span
                className="ml-2 h-px flex-1 bg-gradient-to-r from-rune/30 to-transparent"
                aria-hidden
              />
              {onAddCard && (
                <button
                  type="button"
                  onClick={() => onAddCard(category)}
                  title={`Add a card to ${category}`}
                  aria-label={`Add a card to ${category}`}
                  className="flex shrink-0 items-center gap-1 rounded-md border border-rune/30 px-2 py-1 text-[11px] font-medium text-rune/90 transition-colors hover:border-rune/60 hover:bg-rune/5 hover:text-rune"
                >
                  <Plus className="size-3" strokeWidth={2} aria-hidden />
                  Add
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {group.map((card) => {
                const idx = globalIndex++;
                return (
                  <CardTile
                    key={card.oracle_id}
                    card={card}
                    onClick={() => onCardClick?.(card)}
                    animationIndex={animate ? idx : undefined}
                  />
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
