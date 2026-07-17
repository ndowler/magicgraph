"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BuyCardButton } from "@/components/buy-button";
import { fetchCombos } from "@/lib/api";
import type { ActiveCombo, ComboRadarData, OneAwayCombo } from "@/lib/types";

interface ComboRadarProps {
  deckOracleIds: string[];
}

export function ComboRadar({ deckOracleIds }: ComboRadarProps) {
  const [data, setData] = useState<ComboRadarData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCombos = useCallback(async () => {
    if (deckOracleIds.length === 0) {
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await fetchCombos(deckOracleIds);
      setData(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load combos");
    } finally {
      setLoading(false);
    }
  }, [deckOracleIds]);

  useEffect(() => {
    loadCombos();
  }, [loadCombos]);

  const activeCount = data?.active_combos.length ?? 0;
  const oneAwayCount = data?.one_away_combos.length ?? 0;
  const totalCount = activeCount + oneAwayCount;

  return (
    <Card className="w-full">
      <CardHeader className="border-b pb-3">
        <CardTitle className="flex items-center gap-2">
          <RadarIcon className="size-4 text-primary" />
          Combo Radar
          {totalCount > 0 && (
            <Badge variant="secondary" className="ml-auto">
              {totalCount} detected
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {loading && <LoadingState />}
        {error && <ErrorState message={error} />}
        {!loading && !error && data && totalCount === 0 && <EmptyState />}
        {!loading && !error && data && totalCount > 0 && (
          <Tabs defaultValue="active">
            <TabsList className="mx-4 mt-3" variant="line">
              <TabsTrigger value="active">
                Active
                {activeCount > 0 && (
                  <Badge
                    variant="default"
                    className="ml-1.5 bg-green-600 text-white"
                  >
                    {activeCount}
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="one-away">
                One Away
                {oneAwayCount > 0 && (
                  <Badge
                    variant="default"
                    className="ml-1.5 bg-amber-500 text-white"
                  >
                    {oneAwayCount}
                  </Badge>
                )}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="active">
              <ScrollArea className="max-h-80">
                <div className="space-y-1 p-4">
                  {activeCount === 0 ? (
                    <p className="py-4 text-center text-sm text-muted-foreground">
                      No active combos in your deck yet.
                    </p>
                  ) : (
                    data.active_combos.map((combo) => (
                      <ActiveComboItem key={combo.combo_id} combo={combo} />
                    ))
                  )}
                </div>
              </ScrollArea>
            </TabsContent>

            <TabsContent value="one-away">
              <ScrollArea className="max-h-80">
                <div className="space-y-1 p-4">
                  {oneAwayCount === 0 ? (
                    <p className="py-4 text-center text-sm text-muted-foreground">
                      No near-miss combos detected.
                    </p>
                  ) : (
                    data.one_away_combos.map((combo) => (
                      <OneAwayComboItem key={combo.combo_id} combo={combo} />
                    ))
                  )}
                </div>
              </ScrollArea>
            </TabsContent>
          </Tabs>
        )}
      </CardContent>
    </Card>
  );
}

function ActiveComboItem({ combo }: { combo: ActiveCombo }) {
  return (
    <div className="rounded-lg border border-green-500/20 bg-green-500/5 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-green-700 dark:text-green-400">
            {combo.name ?? "Unnamed Combo"}
          </p>
          {combo.result_text && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {combo.result_text}
            </p>
          )}
        </div>
        <Badge variant="outline" className="shrink-0 border-green-500/30 text-green-600">
          Active
        </Badge>
      </div>
      <Separator className="my-2" />
      <TooltipProvider>
        <div className="flex flex-wrap gap-1.5">
          {combo.cards.map((card) => (
            <Tooltip key={card.oracle_id}>
              <TooltipTrigger>
                <Badge variant="secondary" className="cursor-default text-xs">
                  {card.name}
                </Badge>
              </TooltipTrigger>
              <TooltipContent>{card.name}</TooltipContent>
            </Tooltip>
          ))}
        </div>
      </TooltipProvider>
      {combo.description && (
        <p className="mt-2 text-xs italic text-muted-foreground">
          {combo.description}
        </p>
      )}
    </div>
  );
}

function OneAwayComboItem({ combo }: { combo: OneAwayCombo }) {
  return (
    <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-amber-700 dark:text-amber-400">
            {combo.name ?? "Unnamed Combo"}
          </p>
          {combo.result_text && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {combo.result_text}
            </p>
          )}
        </div>
        <Badge variant="outline" className="shrink-0 border-amber-500/30 text-amber-600">
          +1 card
        </Badge>
      </div>
      <Separator className="my-2" />
      <TooltipProvider>
        <div className="flex flex-wrap items-center gap-1.5">
          {combo.cards_in_deck.map((card) => (
            <Tooltip key={card.oracle_id}>
              <TooltipTrigger>
                <Badge variant="secondary" className="cursor-default text-xs">
                  {card.name}
                </Badge>
              </TooltipTrigger>
              <TooltipContent>Already in deck</TooltipContent>
            </Tooltip>
          ))}
          {combo.missing_card && (
            <>
              <span className="text-xs text-muted-foreground">+</span>
              <Tooltip>
                <TooltipTrigger>
                  <Badge
                    variant="outline"
                    className="cursor-default border-amber-500/50 text-xs font-semibold text-amber-700 dark:text-amber-400"
                  >
                    {combo.missing_card.name}
                  </Badge>
                </TooltipTrigger>
                <TooltipContent>Add this card to complete the combo</TooltipContent>
              </Tooltip>
            </>
          )}
        </div>
      </TooltipProvider>
      {combo.missing_card && (
        <div className="mt-2.5">
          <BuyCardButton
            cardName={combo.missing_card.name}
            label={`Buy ${combo.missing_card.name} to complete`}
            size="xs"
            variant="outline"
            className="w-full border-amber-500/40 text-amber-700 hover:bg-amber-500/10 dark:text-amber-400"
          />
        </div>
      )}
      {combo.description && (
        <p className="mt-2 text-xs italic text-muted-foreground">
          {combo.description}
        </p>
      )}
    </div>
  );
}

function LoadingState() {
  return (
    <div className="flex items-center justify-center p-8">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <SpinnerIcon className="size-4 animate-spin" />
        Scanning for combos...
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center gap-2 p-8 text-center">
      <RadarIcon className="size-8 text-muted-foreground/50" />
      <p className="text-sm text-muted-foreground">
        No combos detected in your deck.
      </p>
      <p className="text-xs text-muted-foreground/70">
        Combos will appear here as you add cards with known synergies.
      </p>
    </div>
  );
}

function ErrorState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 p-8 text-center">
      <p className="text-sm text-destructive">Failed to load combo data</p>
      <p className="text-xs text-muted-foreground">{message}</p>
    </div>
  );
}

function RadarIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M19.07 4.93A10 10 0 0 0 6.99 3.34" />
      <path d="M4 6h.01" />
      <path d="M2.29 9.62A10 10 0 1 0 21.31 8.35" />
      <path d="M16.24 7.76A6 6 0 1 0 8.23 16.67" />
      <path d="M12 18h.01" />
      <path d="M17.99 11.66A6 6 0 0 1 15.77 16.67" />
      <circle cx="12" cy="12" r="2" />
      <path d="m13.41 10.59 5.66-5.66" />
    </svg>
  );
}

function SpinnerIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}
