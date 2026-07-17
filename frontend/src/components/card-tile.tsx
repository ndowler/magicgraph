"use client";

import Image from "next/image";
import type { DeckCard } from "@/lib/types";
import { cn } from "@/lib/utils";

interface CardTileProps {
  card: DeckCard;
  onClick?: () => void;
  animationIndex?: number;
}

export function CardTile({ card, onClick, animationIndex }: CardTileProps) {
  const shouldAnimate = animationIndex !== undefined;
  const isStandout = card.score >= 0.75;

  return (
    <button
      className={cn(
        "group relative cursor-pointer overflow-hidden rounded-lg border bg-card text-left transition-all duration-200",
        isStandout ? "border-rune/35" : "border-border",
        "hover:-translate-y-0.5 hover:glow-card-hover",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        shouldAnimate && "animate-card-appear",
      )}
      style={
        shouldAnimate
          ? { animationDelay: `${Math.min(animationIndex, 60) * 30}ms` }
          : undefined
      }
      onClick={onClick}
    >
      {card.image_url ? (
        <Image
          src={card.image_url}
          alt={card.name}
          width={244}
          height={340}
          className="aspect-[488/680] h-auto w-full object-cover"
          loading="lazy"
        />
      ) : (
        <div className="flex aspect-[488/680] w-full items-center justify-center bg-muted p-3">
          <span className="text-center text-xs leading-tight text-muted-foreground">
            {card.name}
          </span>
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col justify-end bg-gradient-to-t from-[oklch(0.08_0.012_170)]/95 via-[oklch(0.08_0.012_170)]/65 to-transparent p-2.5 pt-12 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
        <p className="font-display text-[13px] font-semibold leading-tight text-foreground drop-shadow-sm">
          {card.name}
        </p>
        <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-foreground/75">
          {card.explanation}
        </p>
      </div>

      <div
        className={cn(
          "pointer-events-none absolute right-1.5 top-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums opacity-0 backdrop-blur-sm transition-opacity duration-200 group-hover:opacity-100",
          isStandout
            ? "bg-[oklch(0.78_0.12_80/0.9)] text-[oklch(0.18_0.015_170)] ring-1 ring-rune"
            : "bg-black/65 text-white",
        )}
      >
        {card.score.toFixed(1)}
      </div>
    </button>
  );
}
