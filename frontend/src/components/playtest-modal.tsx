"use client";

import { useCallback, useState } from "react";
import Image from "next/image";
import { Dices, RefreshCw, Plus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { DeckCard } from "@/lib/types";

interface PlaytestModalProps {
  cards: DeckCard[];
  commanderName?: string;
}

function shuffle<T>(input: T[]): T[] {
  const arr = [...input];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function PlaytestModal({ cards, commanderName }: PlaytestModalProps) {
  const [library, setLibrary] = useState<DeckCard[]>([]);
  const [hand, setHand] = useState<DeckCard[]>([]);
  const [mulligans, setMulligans] = useState(0);
  const [drawn, setDrawn] = useState(0);

  const dealHand = useCallback(
    (mullCount: number) => {
      const shuffled = shuffle(cards);
      setHand(shuffled.slice(0, 7));
      setLibrary(shuffled.slice(7));
      setMulligans(mullCount);
      setDrawn(0);
    },
    [cards],
  );

  const handleOpenChange = useCallback(
    (open: boolean) => {
      if (open) dealHand(0);
    },
    [dealHand],
  );

  const handleMulligan = useCallback(() => {
    dealHand(mulligans + 1);
  }, [dealHand, mulligans]);

  const handleDraw = useCallback(() => {
    setLibrary((prev) => {
      if (prev.length === 0) return prev;
      const [next, ...rest] = prev;
      setHand((h) => [...h, next]);
      setDrawn((d) => d + 1);
      return rest;
    });
  }, []);

  const keepCount = Math.max(7 - mulligans, 0);

  return (
    <Dialog onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className="h-7 gap-1.5 border-rune/40 text-xs text-rune"
          />
        }
      >
        <Dices className="size-3.5" />
        Playtest
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Opening Hand</DialogTitle>
          <DialogDescription>
            {commanderName ? `Goldfishing ${commanderName} — ` : ""}
            shuffle up, judge your keep, draw into the game.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={handleMulligan}>
            <RefreshCw className="size-3.5" />
            Mulligan
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={handleDraw}
            disabled={library.length === 0}
          >
            <Plus className="size-3.5" />
            Draw
          </Button>
          <Button variant="ghost" size="sm" onClick={() => dealHand(0)}>
            New hand
          </Button>
          <div className="ml-auto flex items-center gap-2">
            {mulligans > 0 && (
              <Badge variant="outline" className="border-yellow-500/40 text-xs text-yellow-400">
                Mulligan #{mulligans} — keep {keepCount}, bottom {mulligans}
              </Badge>
            )}
            {drawn > 0 && (
              <Badge variant="secondary" className="text-xs">
                +{drawn} drawn
              </Badge>
            )}
            <Badge variant="secondary" className="text-xs">
              {library.length} in library
            </Badge>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2 sm:grid-cols-5 md:grid-cols-7">
          {hand.map((card, i) => (
            <div
              key={`${card.oracle_id}-${i}`}
              className="animate-in fade-in slide-in-from-bottom-2 duration-300"
              style={{ animationDelay: `${i * 40}ms`, animationFillMode: "backwards" }}
            >
              {card.image_url ? (
                <Image
                  src={card.image_url}
                  alt={card.name}
                  width={146}
                  height={204}
                  className="aspect-[488/680] h-auto w-full rounded-md border border-border shadow-md"
                  title={card.name}
                />
              ) : (
                <div className="flex aspect-[488/680] items-center justify-center rounded-md border border-border bg-muted p-1 text-center text-[10px]">
                  {card.name}
                </div>
              )}
            </div>
          ))}
        </div>

        {hand.length === 0 && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            No cards to draw — build a deck first.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
