"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { X, Sparkles, Target, Layers, Zap, TrendingUp, ArrowLeftRight, ChevronLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { BuyCardButton } from "@/components/buy-button";
import { CardArtViewer } from "@/components/card-art-viewer";
import { explainCard, fetchSwapSuggestions } from "@/lib/api";
import type { DeckCard, ExplainData, ScoreComponent, SwapSuggestion } from "@/lib/types";

interface ExplainPanelProps {
  card: DeckCard | null;
  commanderOracleId: string | null;
  deckOracleIds?: string[];
  onSwap?: (oldCard: DeckCard, replacement: SwapSuggestion) => void;
  onClose: () => void;
}

const factorIcons: Record<string, typeof Sparkles> = {
  edhrec_synergy: Sparkles,
  edhrec_inclusion: TrendingUp,
  shared_theme: Layers,
  combo_membership: Zap,
};

const factorColors: Record<string, string> = {
  edhrec_synergy: "bg-[oklch(0.68_0.14_155)]",
  edhrec_inclusion: "bg-[oklch(0.68_0.16_250)]",
  shared_theme: "bg-[oklch(0.7_0.11_200)]",
  combo_membership: "bg-[oklch(0.78_0.12_80)]",
};

function ScoreBar({ component, maxScore }: { component: ScoreComponent; maxScore: number }) {
  const Icon = factorIcons[component.factor] || Target;
  const barColor = factorColors[component.factor] || "bg-gray-500";
  const pct = maxScore > 0 ? Math.max(0, (component.weighted_value / maxScore) * 100) : 0;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-sm">
        <div className="flex items-center gap-1.5">
          <Icon className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="font-medium">{component.label}</span>
        </div>
        <span className="tabular-nums text-muted-foreground">
          {component.weighted_value > 0 ? "+" : ""}
          {component.weighted_value.toFixed(2)}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div
          className={`h-full rounded-full transition-all duration-500 ${barColor}`}
          style={{ width: `${Math.min(pct, 100)}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        {formatComponentDetail(component)}
      </p>
    </div>
  );
}

function formatComponentDetail(c: ScoreComponent): string {
  switch (c.factor) {
    case "edhrec_synergy":
      return c.raw_value !== 0
        ? `Raw synergy: ${c.raw_value > 0 ? "+" : ""}${c.raw_value.toFixed(2)} (×${c.weight} weight)`
        : "No EDHREC synergy data";
    case "edhrec_inclusion":
      return c.raw_value > 0
        ? `${(c.raw_value * 100).toFixed(0)}% of decks include this (×${c.weight} weight)`
        : "No inclusion data";
    case "shared_theme":
      return c.raw_value > 0
        ? `Theme strength: ${(c.raw_value * 100).toFixed(0)}% (×${c.weight} weight)`
        : "No shared themes";
    case "combo_membership":
      return c.raw_value > 0
        ? `Combo signal: ${(c.raw_value * 100).toFixed(0)}% (×${c.weight} weight)`
        : "Not part of any known combo";
    default:
      return `${c.raw_value.toFixed(2)} × ${c.weight}`;
  }
}

/** A diverging bar centered on zero: green extends right for a gain, red left for a loss. */
function DeltaBar({ delta, maxDelta }: { delta: number; maxDelta: number }) {
  const positive = delta >= 0;
  const pct = maxDelta > 0 ? Math.min(50, (Math.abs(delta) / maxDelta) * 50) : 0;
  return (
    <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted">
      <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-border" />
      <div
        className={`absolute inset-y-0 ${positive ? "rounded-r-full bg-emerald-500" : "rounded-l-full bg-red-500"}`}
        style={positive ? { left: "50%", width: `${pct}%` } : { right: "50%", width: `${pct}%` }}
      />
    </div>
  );
}

function CardSummary({
  label,
  name,
  typeLine,
  imageUrl,
  score,
  accent,
}: {
  label: string;
  name: string;
  typeLine?: string | null;
  imageUrl?: string | null;
  score: number;
  accent: "current" | "replacement";
}) {
  return (
    <div className="min-w-0 rounded-lg border bg-muted/40 p-2.5">
      <p
        className={`mb-1.5 text-[11px] font-semibold uppercase tracking-wide ${
          accent === "replacement" ? "text-emerald-500" : "text-muted-foreground"
        }`}
      >
        {label}
      </p>
      <div className="flex gap-2">
        {imageUrl && (
          <Image
            src={imageUrl}
            alt={name}
            width={44}
            height={61}
            className="h-auto shrink-0 rounded-sm border border-border"
          />
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-medium leading-tight">{name}</p>
          {typeLine && (
            <p className="truncate text-xs italic text-muted-foreground">{typeLine}</p>
          )}
          <p className="mt-1 text-xs text-muted-foreground">
            Score{" "}
            <span className="font-semibold tabular-nums text-foreground">
              {score.toFixed(2)}
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}

interface CompareViewProps {
  currentCard: DeckCard;
  currentData: ExplainData | null;
  swap: SwapSuggestion;
  swapData: ExplainData | null;
  loading: boolean;
  error: string | null;
  onBack: () => void;
  onConfirm: () => void;
}

function CompareView({
  currentCard,
  currentData,
  swap,
  swapData,
  loading,
  error,
  onBack,
  onConfirm,
}: CompareViewProps) {
  const oldTotal = currentData?.score ?? currentCard.score;
  const newTotal = swapData?.score ?? swap.score;
  const totalDelta = newTotal - oldTotal;

  // Union of factors across both cards, preserving a stable order.
  const factors: { factor: string; label: string; old: number; neu: number }[] = [];
  const index: Record<string, number> = {};
  const merge = (comps: ScoreComponent[] | undefined, key: "old" | "neu") => {
    for (const c of comps ?? []) {
      if (index[c.factor] === undefined) {
        index[c.factor] = factors.length;
        factors.push({ factor: c.factor, label: c.label, old: 0, neu: 0 });
      }
      factors[index[c.factor]][key] = c.weighted_value;
    }
  };
  merge(currentData?.score_components, "old");
  merge(swapData?.score_components, "neu");

  const maxDelta = Math.max(
    ...factors.map((f) => Math.abs(f.neu - f.old)),
    Math.abs(totalDelta),
    1,
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronLeft className="size-4" />
          Back to list
        </button>
      </div>

      {/* Side-by-side card summaries */}
      <div className="grid grid-cols-2 gap-2.5">
        <CardSummary
          label="In deck"
          name={currentCard.name}
          typeLine={currentData?.slot_category ?? currentCard.type_line}
          imageUrl={currentData?.image_url ?? currentCard.image_url}
          score={oldTotal}
          accent="current"
        />
        <CardSummary
          label="Replacement"
          name={swap.name}
          typeLine={swapData?.slot_category ?? swap.type_line}
          imageUrl={swapData?.image_url ?? swap.image_url}
          score={newTotal}
          accent="replacement"
        />
      </div>

      {/* Net score change */}
      <div className="rounded-lg border bg-muted/40 p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-sm font-medium">Net score change</span>
          <span
            className={`text-sm font-bold tabular-nums ${
              totalDelta >= 0 ? "text-emerald-500" : "text-red-500"
            }`}
          >
            {totalDelta >= 0 ? "+" : ""}
            {totalDelta.toFixed(2)}
          </span>
        </div>
        <DeltaBar delta={totalDelta} maxDelta={maxDelta} />
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {loading && (
        <div className="space-y-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      )}

      {/* Per-factor deltas */}
      {!loading && factors.length > 0 && (
        <section className="space-y-3">
          <h4 className="chapter-title">Stat by stat</h4>
          {factors.map((f) => {
            const delta = f.neu - f.old;
            const Icon = factorIcons[f.factor] || Target;
            return (
              <div key={f.factor} className="space-y-1">
                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-1.5">
                    <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="font-medium">{f.label}</span>
                  </div>
                  <span
                    className={`tabular-nums font-semibold ${
                      delta > 0
                        ? "text-emerald-500"
                        : delta < 0
                          ? "text-red-500"
                          : "text-muted-foreground"
                    }`}
                  >
                    {delta > 0 ? "+" : ""}
                    {delta.toFixed(2)}
                  </span>
                </div>
                <DeltaBar delta={delta} maxDelta={maxDelta} />
                <div className="flex justify-between text-[11px] tabular-nums text-muted-foreground">
                  <span>was {f.old.toFixed(2)}</span>
                  <span>now {f.neu.toFixed(2)}</span>
                </div>
              </div>
            );
          })}
        </section>
      )}

      <Button
        className="w-full gap-1.5"
        onClick={onConfirm}
      >
        <ArrowLeftRight className="size-3.5" />
        Swap in {swap.name}
      </Button>
    </div>
  );
}

export function ExplainPanel({
  card,
  commanderOracleId,
  deckOracleIds,
  onSwap,
  onClose,
}: ExplainPanelProps) {
  const [data, setData] = useState<ExplainData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [swaps, setSwaps] = useState<SwapSuggestion[] | null>(null);
  const [swapsLoading, setSwapsLoading] = useState(false);
  const [swapsError, setSwapsError] = useState<string | null>(null);
  const [compareCard, setCompareCard] = useState<SwapSuggestion | null>(null);
  const [compareData, setCompareData] = useState<ExplainData | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);

  const openCompare = useCallback(
    async (swap: SwapSuggestion) => {
      setCompareCard(swap);
      setCompareData(null);
      setCompareError(null);
      if (!commanderOracleId) return;
      setCompareLoading(true);
      try {
        const result = await explainCard(swap.oracle_id, commanderOracleId);
        setCompareData(result);
      } catch (e) {
        setCompareError(e instanceof Error ? e.message : "Failed to load stats");
      } finally {
        setCompareLoading(false);
      }
    },
    [commanderOracleId],
  );

  const closeCompare = useCallback(() => {
    setCompareCard(null);
    setCompareData(null);
    setCompareError(null);
  }, []);

  const loadSwaps = useCallback(async () => {
    if (!card || !commanderOracleId) return;
    setSwapsLoading(true);
    setSwapsError(null);
    try {
      const result = await fetchSwapSuggestions(
        commanderOracleId,
        card.oracle_id,
        deckOracleIds ?? [],
      );
      setSwaps(result.suggestions);
    } catch (e) {
      setSwapsError(e instanceof Error ? e.message : "Failed to load suggestions");
    } finally {
      setSwapsLoading(false);
    }
  }, [card, commanderOracleId, deckOracleIds]);

  useEffect(() => {
    setSwaps(null);
    setSwapsError(null);
    setCompareCard(null);
    setCompareData(null);
    setCompareError(null);
  }, [card?.oracle_id]);

  const fetchExplanation = useCallback(async () => {
    if (!card || !commanderOracleId) return;
    setLoading(true);
    setError(null);
    try {
      const result = await explainCard(card.oracle_id, commanderOracleId);
      setData(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load explanation");
    } finally {
      setLoading(false);
    }
  }, [card, commanderOracleId]);

  useEffect(() => {
    if (card && commanderOracleId) {
      fetchExplanation();
    } else {
      setData(null);
    }
  }, [card, commanderOracleId, fetchExplanation]);

  if (!card) return null;

  const maxScore = data
    ? Math.max(...data.score_components.map((c) => Math.abs(c.weighted_value)), 1)
    : 1;

  return (
    <Dialog open={!!card} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        showCloseButton={false}
        className="max-w-[calc(100%-1.5rem)] gap-0 overflow-hidden p-0 sm:max-w-4xl md:max-w-5xl"
      >
        <div className="flex max-h-[86vh] flex-col md:flex-row">
          {/* Left half — large card art with alternative printings */}
          <div className="relative flex shrink-0 items-center justify-center bg-gradient-to-br from-[oklch(0.24_0.04_160)] via-[oklch(0.18_0.02_168)] to-[oklch(0.14_0.012_170)] p-5 sm:p-8 md:w-1/2">
            <CardArtViewer
              oracleId={card.oracle_id}
              name={card.name}
              fallbackImageUrl={card.image_url}
            />
          </div>

          {/* Right half — scrollable info */}
          <div className="flex min-h-0 flex-1 flex-col md:w-1/2">
            {/* Header */}
            <div className="flex items-start gap-3 border-b border-border px-5 py-4">
              <div className="min-w-0 flex-1">
                <DialogTitle className="font-display truncate text-xl font-semibold leading-tight">
                  {card.name}
                </DialogTitle>
                <p className="mt-0.5 text-sm italic text-muted-foreground">{card.type_line}</p>
                {data && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <Badge variant="secondary" className="text-xs">
                      {data.slot_category}
                    </Badge>
                    <span className="text-sm font-semibold tabular-nums text-foreground">
                      Score: {data.score.toFixed(2)}
                    </span>
                  </div>
                )}
              </div>
              <BuyCardButton cardName={card.name} className="shrink-0" />
              <button
                onClick={onClose}
                className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                aria-label="Close explain panel"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Body */}
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {loading && (
          <div className="space-y-4">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {data && !loading && (
          <div className="space-y-6">
            {/* Reason Path */}
            <section>
              <h3 className="chapter-title mb-2.5">
                Why This Card?
              </h3>
              <ul className="space-y-2">
                {data.reason_path.map((reason, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2 text-sm leading-relaxed"
                  >
                    <span className="mt-1 block h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                    <span>{reason}</span>
                  </li>
                ))}
              </ul>
            </section>

            <Separator />

            {/* Score Breakdown */}
            <section>
              <h3 className="chapter-title mb-3">
                Score Breakdown
              </h3>
              <div className="space-y-4">
                {data.score_components.map((comp) => (
                  <ScoreBar
                    key={comp.factor}
                    component={comp}
                    maxScore={maxScore}
                  />
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between border-t pt-2">
                <span className="text-sm font-medium">Total Score</span>
                <span className="text-sm font-bold tabular-nums">
                  {data.score.toFixed(2)}
                </span>
              </div>
            </section>

            {/* Shared Themes */}
            {data.shared_theme_names.length > 0 && (
              <>
                <Separator />
                <section>
                  <h3 className="chapter-title mb-2.5">
                    Shared with {data.commander_name}
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {data.shared_theme_names.map((theme) => (
                      <Badge key={theme} variant="outline" className="text-xs">
                        {theme}
                      </Badge>
                    ))}
                  </div>
                </section>
              </>
            )}

            {/* Combos */}
            {data.combos.length > 0 && (
              <>
                <Separator />
                <section>
                  <h3 className="chapter-title mb-2.5">
                    Combo Lines
                  </h3>
                  <ul className="space-y-3">
                    {data.combos.map((combo) => (
                      <li
                        key={combo.combo_id}
                        className="rounded-md border bg-muted/40 p-3"
                      >
                        <p className="text-sm font-medium">
                          {combo.name || "Unnamed Combo"}
                        </p>
                        {combo.result_text && (
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {combo.result_text}
                          </p>
                        )}
                        {combo.cards.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {combo.cards.map((cardName) => (
                              <Badge
                                key={cardName}
                                variant={cardName === data.name ? "default" : "secondary"}
                                className="text-xs"
                              >
                                {cardName}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              </>
            )}
          </div>
        )}

        {/* Fallback when no API data yet but card is selected */}
        {!data && !loading && !error && (
          <div className="space-y-4">
            <section>
              <h3 className="chapter-title mb-2">
                Quick Info
              </h3>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Category</span>
                  <span>{card.slot_category}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Score</span>
                  <span className="tabular-nums">{card.score.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Mana Value</span>
                  <span className="tabular-nums">{card.cmc}</span>
                </div>
              </div>
            </section>
            <Separator />
            <section>
              <h3 className="chapter-title mb-2">
                Reason
              </h3>
              <p className="text-sm text-muted-foreground">{card.explanation}</p>
            </section>
          </div>
        )}

        {/* Swap suggestions */}
        {onSwap && !loading && (
          <div className="mt-6 space-y-3">
            <Separator />
            <section>
              {compareCard ? (
                <CompareView
                  currentCard={card}
                  currentData={data}
                  swap={compareCard}
                  swapData={compareData}
                  loading={compareLoading}
                  error={compareError}
                  onBack={closeCompare}
                  onConfirm={() => onSwap(card, compareCard)}
                />
              ) : (
                <>
                  <h3 className="chapter-title mb-2.5">Swap This Card</h3>

                  {!swaps && !swapsLoading && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full gap-1.5 border-rune/40 text-rune"
                      onClick={loadSwaps}
                    >
                      <ArrowLeftRight className="size-3.5" />
                      Find replacements
                    </Button>
                  )}

                  {swapsLoading && (
                    <div className="space-y-2">
                      <Skeleton className="h-12 w-full" />
                      <Skeleton className="h-12 w-full" />
                      <Skeleton className="h-12 w-full" />
                    </div>
                  )}

                  {swapsError && (
                    <p className="text-sm text-destructive">{swapsError}</p>
                  )}

                  {swaps && swaps.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                      No in-color replacements found for this slot.
                    </p>
                  )}

                  {swaps && swaps.length > 0 && (
                    <>
                      <p className="mb-2 text-xs text-muted-foreground">
                        Tap a card to compare its stats side by side.
                      </p>
                      <ul className="space-y-2">
                        {swaps.map((s) => (
                          <li
                            key={s.oracle_id}
                            className="flex items-center gap-2.5 rounded-md border bg-muted/40 p-2"
                          >
                            <button
                              type="button"
                              onClick={() => openCompare(s)}
                              title="Compare stats"
                              className="flex min-w-0 flex-1 items-center gap-2.5 rounded text-left transition-opacity hover:opacity-80"
                            >
                              {s.image_url && (
                                <Image
                                  src={s.image_url}
                                  alt={s.name}
                                  width={34}
                                  height={48}
                                  className="h-auto shrink-0 rounded-sm border border-border"
                                />
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium">{s.name}</p>
                                <p className="truncate text-xs text-muted-foreground">
                                  {s.type_line} · score {s.score.toFixed(2)}
                                </p>
                                <span className="text-xs font-medium text-rune">
                                  Compare stats →
                                </span>
                              </div>
                            </button>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <BuyCardButton
                                cardName={s.name}
                                label="Buy"
                                variant="ghost"
                                size="xs"
                              />
                              <Button
                                variant="secondary"
                                size="sm"
                                className="h-7 gap-1 text-xs"
                                onClick={() => onSwap(card, s)}
                              >
                                <ArrowLeftRight className="size-3" />
                                Swap
                              </Button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </>
              )}
            </section>
          </div>
        )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
