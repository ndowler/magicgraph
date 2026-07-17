"use client";

import { ShoppingCart } from "lucide-react";
import type { VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { AFFILIATE_LINK_REL, buyCardUrl, buyDeckUrl } from "@/lib/buy";

type BtnVariant = VariantProps<typeof buttonVariants>["variant"];
type BtnSize = VariantProps<typeof buttonVariants>["size"];

interface BuyCardButtonProps {
  /** Card to link to on the affiliate retailer. */
  cardName: string;
  label?: string;
  variant?: BtnVariant;
  size?: BtnSize;
  className?: string;
}

/** "Buy Now" link for a single card. Opens the retailer in a new tab. */
export function BuyCardButton({
  cardName,
  label = "Buy Now",
  variant = "outline",
  size = "sm",
  className,
}: BuyCardButtonProps) {
  return (
    <a
      href={buyCardUrl(cardName)}
      target="_blank"
      rel={AFFILIATE_LINK_REL}
      // Prevent triggering an enclosing clickable (e.g. a card tile).
      onClick={(e) => e.stopPropagation()}
      className={cn(buttonVariants({ variant, size }), className)}
    >
      <ShoppingCart aria-hidden />
      {label}
    </a>
  );
}

interface BuyDeckButtonProps {
  /** Full card list to send to the mass-entry basket (commander + 99). */
  cardNames: string[];
  label?: string;
  variant?: BtnVariant;
  size?: BtnSize;
  className?: string;
}

/** Flagship "Buy Deck" link — one click sends the whole list to an affiliate cart. */
export function BuyDeckButton({
  cardNames,
  label = "Buy Deck",
  variant = "default",
  size = "sm",
  className,
}: BuyDeckButtonProps) {
  if (cardNames.length === 0) return null;
  return (
    <a
      href={buyDeckUrl(cardNames)}
      target="_blank"
      rel={AFFILIATE_LINK_REL}
      className={cn(buttonVariants({ variant, size }), className)}
    >
      <ShoppingCart aria-hidden />
      {label}
    </a>
  );
}
