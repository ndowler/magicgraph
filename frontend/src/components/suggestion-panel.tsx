"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Loader2, Plus, Lightbulb } from "lucide-react";
import { fetchSuggestions } from "@/lib/api";
import { CATEGORY_ORDER } from "@/components/deck-grid";
import type { SwapSuggestion } from "@/lib/types";

interface SuggestionPanelProps {
  commanderOracleId: string;
  deckOracleIds: string[];
  /** Bumped whenever the deck changes, to trigger a refresh. */
  deckVersion: number;
  onAdd: (card: SwapSuggestion) => void;
}

function groupByCategory(
  cards: SwapSuggestion[],
): [string, SwapSuggestion[]][] {
  const grouped = cards.reduce<Record<string, SwapSuggestion[]>>((acc, c) => {
    const cat = c.slot_category || "Other";
    (acc[cat] ??= []).push(c);
    return acc;
  }, {});
  return Object.entries(grouped).sort(([a], [b]) => {
    const ai = CATEGORY_ORDER.indexOf(a);
    const bi = CATEGORY_ORDER.indexOf(b);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });
}

export function SuggestionPanel({
  commanderOracleId,
  deckOracleIds,
  deckVersion,
  onAdd,
}: SuggestionPanelProps) {
  const [suggestions, setSuggestions] = useState<SwapSuggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Serialize the id set so the effect only re-runs on real membership changes.
  const idsKey = deckOracleIds.join(",");

  useEffect(() => {
    if (!commanderOracleId) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setLoading(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const resp = await fetchSuggestions(
          commanderOracleId,
          idsKey ? idsKey.split(",") : [],
          null,
          24,
        );
        setSuggestions(resp.suggestions);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load suggestions");
      } finally {
        setLoading(false);
      }
    }, 350);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // deckVersion forces a refresh after add/remove even if idsKey is stable.
  }, [commanderOracleId, idsKey, deckVersion]);

  const handleAdd = useCallback(
    (card: SwapSuggestion) => onAdd(card),
    [onAdd],
  );

  const grouped = groupByCategory(suggestions);

  return (
    <section className="rounded-xl border border-border bg-card/80 p-5 backdrop-blur-sm">
      <div className="mb-4 flex items-center gap-2">
        <Lightbulb className="size-4 text-rune" strokeWidth={1.5} aria-hidden />
        <h2 className="chapter-title m-0">Suggested cards</h2>
        {loading && (
          <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-hidden />
        )}
      </div>

      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : !loading && suggestions.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No more suggestions — nice work filling this one out.
        </p>
      ) : (
        <div className="space-y-5">
          {grouped.map(([category, cards]) => (
            <div key={category}>
              <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                {category}
              </p>
              <ul className="space-y-1">
                {cards.map((card) => (
                  <li key={card.oracle_id}>
                    <button
                      type="button"
                      onClick={() => handleAdd(card)}
                      title={card.explanation || `Add ${card.name}`}
                      className="group flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent"
                    >
                      {card.image_url && (
                        <Image
                          src={card.image_url}
                          alt=""
                          width={26}
                          height={36}
                          className="h-auto shrink-0 rounded-[2px] border border-border object-cover"
                          unoptimized
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{card.name}</p>
                        {card.explanation && (
                          <p className="truncate text-[11px] text-muted-foreground">
                            {card.explanation}
                          </p>
                        )}
                      </div>
                      <Plus
                        className="size-4 shrink-0 text-rune opacity-60 transition-opacity group-hover:opacity-100"
                        aria-hidden
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
