"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import Image from "next/image";
import { Loader2, SlidersHorizontal, Plus } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DeckGrid } from "@/components/deck-grid";
import { ExplainPanel } from "@/components/explain-panel";
import { IntelligenceDock } from "@/components/intelligence-dock";
import { ExportModal } from "@/components/export-modal";
import { PlaytestModal } from "@/components/playtest-modal";
import { BuyDeckButton } from "@/components/buy-button";
import { TuningRig } from "@/components/tuning-rig";
import { DeckChat } from "@/components/deck-chat";
import { AddCardDialog, type CardSearchResult } from "@/components/add-card";
import { ManaPips } from "@/components/mana-pips";
import { api, ApiError, getDeck } from "@/lib/api";
import { artCrop } from "@/lib/art";
import { recordRecentBuild } from "@/lib/recent";
import type {
  Deck,
  DeckCard,
  DeckConstraints,
  Commander,
  SwapSuggestion,
} from "@/lib/types";

interface DeckViewProps {
  commanderName?: string;
  /** When set, load this saved deck instead of auto-building. */
  deckId?: number;
}

interface SearchResult {
  oracle_id: string;
  name: string;
  color_identity: string;
  type_line?: string;
  image_url?: string;
  cmc?: number;
}

interface BuildResponse {
  commander: SearchResult;
  cards: {
    oracle_id: string;
    name: string;
    score: number;
    slot_category: string;
    explanation: string;
    type_line?: string;
    cmc?: number;
    image_url?: string;
    color_identity?: string;
  }[];
  total_cards: number;
  constraints?: DeckConstraints;
  detected_themes?: string[];
}

export function DeckView({ commanderName, deckId }: DeckViewProps) {
  const [deck, setDeck] = useState<Deck | null>(null);
  const [commander, setCommander] = useState<Commander | null>(null);
  const [constraints, setConstraints] = useState<DeckConstraints>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCard, setSelectedCard] = useState<DeckCard | null>(null);
  const [animate, setAnimate] = useState(false);
  const [themes, setThemes] = useState<string[]>([]);
  const [tuning, setTuning] = useState(false);
  const [deckVersion, setDeckVersion] = useState(0);
  const [tuneOpen, setTuneOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addCategory, setAddCategory] = useState<string | undefined>(undefined);
  const tuneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadSavedDeck = useCallback(async (id: number) => {
    try {
      const saved = await getDeck(id);
      const cmdr: Commander = {
        oracle_id: saved.commander.oracle_id,
        name: saved.commander.name,
        color_identity: saved.commander.color_identity
          ? saved.commander.color_identity.split("")
          : [],
        image_url: saved.commander.image_url || "",
        type_line: saved.commander.type_line || "",
        cmc: saved.commander.cmc || 0,
      };
      setCommander(cmdr);
      setDeck({
        id: saved.id,
        name: saved.name,
        commander: cmdr,
        cards: saved.cards.map((c) => ({
          oracle_id: c.oracle_id,
          name: c.name,
          score: c.score,
          slot_category: c.slot_category,
          explanation: c.explanation,
          image_url: c.image_url || "",
          cmc: c.cmc || 0,
          type_line: c.type_line || "",
        })),
        constraints: saved.constraints || {},
      });
      if (saved.constraints) setConstraints(saved.constraints);
      setAnimate(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError("Sign in to view your saved decks.");
      } else {
        setError(err instanceof Error ? err.message : "Failed to load deck");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const loadCommander = useCallback(async () => {
    if (!commanderName) {
      setError("No commander specified");
      setLoading(false);
      return;
    }
    try {
      const results = await api.get<SearchResult[]>(
        `/commanders/search?q=${encodeURIComponent(commanderName)}`,
      );
      if (results.length > 0) {
        const cmdr = results[0];
        setCommander({
          oracle_id: cmdr.oracle_id,
          name: cmdr.name,
          color_identity: cmdr.color_identity ? cmdr.color_identity.split("") : [],
          image_url: cmdr.image_url || "",
          type_line: cmdr.type_line || "",
          cmc: cmdr.cmc || 0,
        });

        const buildResp = await api.post<BuildResponse>("/deck/build", {
          commander_oracle_id: cmdr.oracle_id,
          constraints: {},
        });

        setDeck({
          commander: {
            oracle_id: buildResp.commander.oracle_id,
            name: buildResp.commander.name,
            color_identity: buildResp.commander.color_identity
              ? buildResp.commander.color_identity.split("")
              : [],
            image_url: buildResp.commander.image_url || "",
            type_line: buildResp.commander.type_line || "",
            cmc: buildResp.commander.cmc || 0,
          },
          cards: buildResp.cards.map((c) => ({
            oracle_id: c.oracle_id,
            name: c.name,
            score: c.score,
            slot_category: c.slot_category,
            explanation: c.explanation,
            image_url: c.image_url || "",
            cmc: c.cmc || 0,
            type_line: c.type_line || "",
          })),
          constraints: buildResp.constraints || {},
        });
        if (buildResp.constraints) {
          setConstraints(buildResp.constraints);
        }
        if (buildResp.detected_themes) {
          setThemes(buildResp.detected_themes);
        }
        setAnimate(true);
        recordRecentBuild(cmdr.name, cmdr.image_url || "");
      } else {
        setError(`Commander "${commanderName}" not found`);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load commander",
      );
    } finally {
      setLoading(false);
    }
  }, [commanderName]);

  useEffect(() => {
    if (deckId != null) {
      loadSavedDeck(deckId);
    } else {
      loadCommander();
    }
  }, [deckId, loadSavedDeck, loadCommander]);

  const handleDeckUpdate = useCallback((newDeck: Deck) => {
    if (tuneTimerRef.current) clearTimeout(tuneTimerRef.current);
    setTuning(false);
    setDeck(newDeck);
    setDeckVersion((v) => v + 1);
    setAnimate(true);
    if (newDeck.commander) {
      setCommander(newDeck.commander);
    }
    if (newDeck.constraints) {
      setConstraints(newDeck.constraints);
    }
  }, []);

  const handleConstraintsUpdate = useCallback((newConstraints: DeckConstraints) => {
    setConstraints(newConstraints);
  }, []);

  const handleTune = useCallback(
    (newConstraints: DeckConstraints) => {
      setConstraints(newConstraints);
      if (!commander) return;

      if (tuneTimerRef.current) clearTimeout(tuneTimerRef.current);

      tuneTimerRef.current = setTimeout(async () => {
        setTuning(true);
        try {
          const result = await api.post<BuildResponse>("/deck/tune", {
            commander_oracle_id: commander.oracle_id,
            constraints: newConstraints,
          });

          setDeck({
            commander: {
              oracle_id: result.commander.oracle_id,
              name: result.commander.name,
              color_identity: result.commander.color_identity
                ? result.commander.color_identity.split("")
                : [],
              image_url: result.commander.image_url || "",
              type_line: result.commander.type_line || "",
              cmc: result.commander.cmc || 0,
            },
            cards: result.cards.map((c) => ({
              oracle_id: c.oracle_id,
              name: c.name,
              score: c.score,
              slot_category: c.slot_category,
              explanation: c.explanation,
              image_url: c.image_url || "",
              cmc: c.cmc || 0,
              type_line: c.type_line || "",
            })),
            constraints: result.constraints || newConstraints,
          });

          if (result.detected_themes) {
            setThemes(result.detected_themes);
          }
          setDeckVersion((v) => v + 1);
          setAnimate(true);
        } catch (err) {
          console.error("Tune failed:", err);
        } finally {
          setTuning(false);
        }
      }, 500);
    },
    [commander],
  );

  useEffect(() => {
    return () => {
      if (tuneTimerRef.current) clearTimeout(tuneTimerRef.current);
    };
  }, []);

  const cardNameLookup = useMemo(() => {
    const map: Record<string, string> = {};
    if (deck) {
      for (const card of deck.cards) {
        map[card.oracle_id] = card.name;
      }
    }
    return map;
  }, [deck]);

  const deckOracleIds = useMemo(
    () => deck?.cards.map((c) => c.oracle_id) ?? [],
    [deck],
  );

  const handleSwap = useCallback(
    (oldCard: DeckCard, replacement: SwapSuggestion) => {
      const newCard: DeckCard = {
        oracle_id: replacement.oracle_id,
        name: replacement.name,
        score: replacement.score,
        slot_category: replacement.slot_category || oldCard.slot_category,
        explanation: replacement.explanation,
        image_url: replacement.image_url || "",
        cmc: replacement.cmc ?? 0,
        type_line: replacement.type_line || "",
      };
      setDeck((prev) =>
        prev
          ? {
              ...prev,
              cards: prev.cards.map((c) =>
                c.oracle_id === oldCard.oracle_id ? newCard : c,
              ),
            }
          : prev,
      );
      // Record the choice so future tunes keep the replacement and drop the old card
      setConstraints((prev) => ({
        ...prev,
        pinned_cards: [
          ...new Set([...(prev.pinned_cards ?? []), replacement.oracle_id]),
        ],
        banned_cards: [
          ...new Set([...(prev.banned_cards ?? []), oldCard.oracle_id]),
        ],
      }));
      setDeckVersion((v) => v + 1);
      setSelectedCard(null);
    },
    [],
  );

  const openAdd = useCallback((category?: string) => {
    setAddCategory(category);
    setAddOpen(true);
  }, []);

  const handleAddCard = useCallback(
    (card: CardSearchResult, category: string) => {
      const newCard: DeckCard = {
        oracle_id: card.oracle_id,
        name: card.name,
        score: 0,
        slot_category: category,
        explanation: "Added manually.",
        image_url: card.image_url || "",
        cmc: card.cmc ?? 0,
        type_line: card.type_line || "",
      };
      setDeck((prev) =>
        prev && !prev.cards.some((c) => c.oracle_id === newCard.oracle_id)
          ? { ...prev, cards: [...prev.cards, newCard] }
          : prev,
      );
      // Pin the addition so future tunes keep it rather than dropping it.
      setConstraints((prev) => ({
        ...prev,
        pinned_cards: [
          ...new Set([...(prev.pinned_cards ?? []), card.oracle_id]),
        ],
      }));
      setDeckVersion((v) => v + 1);
      setAddOpen(false);
    },
    [],
  );

  const handleCardClick = useCallback((card: DeckCard) => {
    setSelectedCard((prev) => (prev?.oracle_id === card.oracle_id ? null : card));
  }, []);

  const handleCardSelectById = useCallback(
    (oracleId: string) => {
      const card = deck?.cards.find((c) => c.oracle_id === oracleId);
      if (card) setSelectedCard(card);
    },
    [deck],
  );

  const handleCloseExplain = useCallback(() => {
    setSelectedCard(null);
  }, []);

  if (error) {
    return (
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col items-center justify-center gap-4 px-4 py-8">
        <p className="text-destructive">{error}</p>
        <DeckChat
          commanderName={commanderName}
          onDeckUpdate={handleDeckUpdate}
          onConstraintsUpdate={handleConstraintsUpdate}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 gap-6 px-4 py-8">
      <div className="min-w-0 flex-1 space-y-8">
        {/* Commander hero — full-bleed art banner */}
        <header className="relative overflow-hidden rounded-2xl border border-border/60 shadow-[0_16px_48px_-16px_oklch(0.64_0.13_155/0.3)]">
          {commander?.image_url ? (
            <Image
              src={artCrop(commander.image_url)!}
              alt=""
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 60rem"
              className="object-cover object-[center_20%]"
              aria-hidden
            />
          ) : (
            <div
              className="absolute inset-0 bg-gradient-to-br from-[oklch(0.26_0.05_160)] via-[oklch(0.2_0.03_168)] to-[oklch(0.16_0.012_170)]"
              aria-hidden
            />
          )}
          <div className="banner-scrim absolute inset-0" aria-hidden />

          <div className="relative flex items-end gap-5 p-5 pt-24 sm:p-6 sm:pt-36">
            {commander?.image_url && (
              <div className="relative hidden shrink-0 sm:block">
                <div
                  className="absolute -inset-1 rounded-xl bg-gradient-to-br from-[oklch(0.78_0.12_80/0.35)] via-[oklch(0.64_0.13_155/0.25)] to-transparent blur-md"
                  aria-hidden
                />
                <div className="relative overflow-hidden rounded-lg border border-rune/40 shadow-[0_8px_24px_-8px_oklch(0.64_0.13_155/0.5)]">
                  <Image
                    src={commander.image_url}
                    alt={commander.name}
                    width={88}
                    height={123}
                    className="aspect-[488/680] h-auto w-[88px] object-cover"
                    priority
                  />
                </div>
              </div>
            )}
            <div className="min-w-0 flex-1">
              {deck?.name && <div className="chapter-title mb-1">{deck.name}</div>}
              <h1 className="font-display truncate text-3xl font-semibold tracking-tight drop-shadow-md sm:text-4xl">
                {commander?.name || commanderName}
              </h1>
              {commander && (
                <p className="mt-1 truncate text-sm italic text-foreground/75">
                  {commander.type_line}
                </p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2">
              {commander?.color_identity && commander.color_identity.length > 0 && (
                <ManaPips colors={commander.color_identity} size="md" />
              )}
              {deck && (
                <>
                  <Badge variant="secondary" className="text-xs">
                    {deck.cards.length + 1} cards
                  </Badge>
                  {constraints.budget && (
                    <Badge variant="outline" className="border-rune/40 text-xs text-rune">
                      ${constraints.budget} budget
                    </Badge>
                  )}
                  {constraints.power_bracket && (
                    <Badge variant="outline" className="border-rune/40 text-xs text-rune">
                      Bracket {constraints.power_bracket}
                    </Badge>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1.5 border-rune/40 text-xs text-rune"
                    onClick={() => openAdd()}
                  >
                    <Plus className="size-3.5" />
                    Add card
                  </Button>
                  <BuyDeckButton
                    cardNames={[
                      ...(commander ? [commander.name] : []),
                      ...deck.cards.map((c) => c.name),
                    ]}
                  />
                  <ExportModal deck={deck} />
                  <PlaytestModal
                    cards={deck.cards}
                    commanderName={commander?.name}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1.5 border-rune/40 text-xs text-rune lg:hidden"
                    onClick={() => setTuneOpen(true)}
                  >
                    <SlidersHorizontal className="size-3.5" />
                    Tune
                  </Button>
                </>
              )}
              </div>
            </div>
          </div>
        </header>

        <div className="rune-divider" aria-hidden />

        {/* Card grid */}
        {loading ? (
          <SummoningState />
        ) : deck ? (
          <>
            <DeckGrid
              key={deckVersion}
              cards={deck.cards}
              onCardClick={handleCardClick}
              onAddCard={openAdd}
              animate={animate}
            />
            {commander && (
              <IntelligenceDock
                commanderOracleId={commander.oracle_id}
                cards={deck.cards}
                deckVersion={deckVersion}
                onCardSelect={handleCardSelectById}
              />
            )}
          </>
        ) : null}
      </div>

      {/* Tuning Rig — desktop sidebar */}
      <aside className="hidden w-72 shrink-0 lg:block">
        <div className="sticky top-8 max-h-[calc(100vh-4rem)] overflow-y-auto rounded-xl border border-border bg-card/80 backdrop-blur-sm">
          <TuningRig
            constraints={constraints}
            themes={themes}
            tuning={tuning}
            cardNameLookup={cardNameLookup}
            onChange={handleTune}
          />
        </div>
      </aside>

      {/* Tuning Rig — mobile dialog */}
      <Dialog open={tuneOpen} onOpenChange={(val) => setTuneOpen(val)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
          <TuningRig
            constraints={constraints}
            themes={themes}
            tuning={tuning}
            cardNameLookup={cardNameLookup}
            onChange={handleTune}
          />
        </DialogContent>
      </Dialog>

      {/* Add-card dialog */}
      <AddCardDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        initialCategory={addCategory}
        existingOracleIds={
          new Set([
            ...deckOracleIds,
            ...(commander ? [commander.oracle_id] : []),
          ])
        }
        onAdd={handleAddCard}
      />

      {/* Explain panel (slide-over) */}
      <ExplainPanel
        card={selectedCard}
        commanderOracleId={commander?.oracle_id ?? null}
        deckOracleIds={deckOracleIds}
        onSwap={handleSwap}
        onClose={handleCloseExplain}
      />

      {/* Floating chat */}
      <DeckChat
        commanderOracleId={commander?.oracle_id}
        commanderName={commander?.name || commanderName}
        constraints={constraints}
        currentCardNames={deck?.cards.map((c) => c.name)}
        onDeckUpdate={handleDeckUpdate}
        onConstraintsUpdate={handleConstraintsUpdate}
      />
    </div>
  );
}

const SUMMON_LINES = [
  "Consulting the graph…",
  "Weighing ten thousand synergies…",
  "Auditioning ramp packages…",
  "Scrying for combo lines…",
  "Cutting the 101st card…",
  "Inscribing explanations…",
];

function SummoningState() {
  const [lineIndex, setLineIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(
      () => setLineIndex((i) => (i + 1) % SUMMON_LINES.length),
      2000,
    );
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="space-y-8" role="status" aria-live="polite">
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin text-rune" aria-hidden />
        <span key={lineIndex} className="animate-card-appear italic">
          {SUMMON_LINES[lineIndex]}
        </span>
      </div>
      {[12, 8, 6].map((count, sectionIdx) => (
        <div key={sectionIdx}>
          <div className="mb-3 flex items-center gap-2">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-5 w-6 rounded-full" />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {Array.from({ length: count }).map((_, i) => (
              <Skeleton
                key={i}
                className="aspect-[488/680] rounded-lg"
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
