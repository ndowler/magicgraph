"use client";

import { useEffect, useMemo, useState } from "react";
import { Stethoscope, Radar, Network } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { ComboRadar } from "@/components/combo-radar";
import { DeckDoctor } from "@/components/deck-doctor";
import { SynergyMap } from "@/components/synergy-map";
import { fetchSynergyMap } from "@/lib/api";
import type { DeckCard, SynergyMapData } from "@/lib/types";

interface IntelligenceDockProps {
  commanderOracleId: string;
  cards: DeckCard[];
  deckVersion: number;
  onCardSelect?: (oracleId: string) => void;
}

export function IntelligenceDock({
  commanderOracleId,
  cards,
  deckVersion,
  onCardSelect,
}: IntelligenceDockProps) {
  const [tab, setTab] = useState("doctor");
  const [mapData, setMapData] = useState<SynergyMapData | null>(null);
  const [mapLoading, setMapLoading] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [mapVersion, setMapVersion] = useState(-1);

  const deckOracleIds = useMemo(
    () => cards.map((c) => c.oracle_id),
    [cards],
  );

  // Fetch the synergy map lazily: only when its tab is open, and refetch
  // when the deck actually changes underneath it.
  useEffect(() => {
    if (tab !== "map" || cards.length === 0) return;
    if (mapVersion === deckVersion && mapData) return;

    let cancelled = false;
    setMapLoading(true);
    setMapError(null);

    const slotCategories: Record<string, string> = {};
    for (const card of cards) {
      if (card.slot_category) slotCategories[card.oracle_id] = card.slot_category;
    }

    fetchSynergyMap(commanderOracleId, deckOracleIds, slotCategories)
      .then((data) => {
        if (cancelled) return;
        setMapData(data);
        setMapVersion(deckVersion);
      })
      .catch((e) => {
        if (cancelled) return;
        setMapError(e instanceof Error ? e.message : "Failed to load synergy map");
      })
      .finally(() => {
        if (!cancelled) setMapLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tab, deckVersion, mapVersion, mapData, cards, commanderOracleId, deckOracleIds]);

  if (cards.length === 0) return null;

  return (
    <section className="rounded-xl border border-border bg-card/80 backdrop-blur-sm">
      <Tabs value={tab} onValueChange={setTab} className="w-full">
        <div className="border-b border-border px-4 pt-3">
          <TabsList className="h-9 bg-transparent p-0">
            <TabsTrigger value="doctor" className="gap-1.5 text-xs">
              <Stethoscope className="size-3.5" />
              Deck Doctor
            </TabsTrigger>
            <TabsTrigger value="combos" className="gap-1.5 text-xs">
              <Radar className="size-3.5" />
              Combo Radar
            </TabsTrigger>
            <TabsTrigger value="map" className="gap-1.5 text-xs">
              <Network className="size-3.5" />
              Synergy Map
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="doctor" className="p-4">
          <DeckDoctor
            key={`doctor-${deckVersion}`}
            commanderOracleId={commanderOracleId}
            cards={cards}
          />
        </TabsContent>

        <TabsContent value="combos" className="p-4">
          <ComboRadar key={`combos-${deckVersion}`} deckOracleIds={deckOracleIds} />
        </TabsContent>

        <TabsContent value="map" className="p-4">
          {mapLoading && (
            <div className="space-y-3">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-[420px] w-full rounded-lg" />
            </div>
          )}
          {mapError && <p className="text-sm text-destructive">{mapError}</p>}
          {mapData && !mapLoading && !mapError && (
            <SynergyMap
              nodes={mapData.nodes}
              edges={mapData.edges}
              onNodeClick={onCardSelect}
            />
          )}
        </TabsContent>
      </Tabs>
    </section>
  );
}
