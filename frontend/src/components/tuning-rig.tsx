"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import Image from "next/image";
import { Search, X, Loader2 } from "lucide-react";
import type { DeckConstraints } from "@/lib/types";
import { Slider } from "@/components/ui/slider";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";

interface TuningRigProps {
  constraints: DeckConstraints;
  themes?: string[];
  tuning?: boolean;
  cardNameLookup?: Record<string, string>;
  onChange: (constraints: DeckConstraints) => void;
}

interface CardInfo {
  oracle_id: string;
  name: string;
  type_line?: string;
  image_url?: string;
}

const POWER_LABELS: Record<number, string> = {
  1: "Jank",
  2: "Casual",
  3: "Focused",
  4: "Optimized",
  5: "cEDH",
};

function first(v: number | readonly number[]): number {
  return Array.isArray(v) ? v[0] : (v as number);
}

function CardSearchInput({
  placeholder,
  exclude,
  onSelect,
}: {
  placeholder: string;
  exclude: Set<string>;
  onSelect: (card: CardInfo) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CardInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const search = useCallback(
    async (q: string) => {
      if (q.length < 2) {
        setResults([]);
        setOpen(false);
        return;
      }
      setLoading(true);
      try {
        const data = await api.get<CardInfo[]>(
          `/commanders/search?q=${encodeURIComponent(q)}&limit=6&commanders_only=false`,
        );
        const filtered = data.filter((c) => !exclude.has(c.oracle_id));
        setResults(filtered);
        setOpen(filtered.length > 0);
      } catch {
        setResults([]);
        setOpen(false);
      } finally {
        setLoading(false);
      }
    },
    [exclude],
  );

  const handleInput = (val: string) => {
    setQuery(val);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => search(val), 200);
  };

  const pick = (card: CardInfo) => {
    onSelect(card);
    setQuery("");
    setResults([]);
    setOpen(false);
  };

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => {
      document.removeEventListener("mousedown", handler);
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  return (
    <div ref={wrapperRef} className="relative">
      <div className="relative">
        <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => handleInput(e.target.value)}
          onFocus={() => results.length > 0 && setOpen(true)}
          placeholder={placeholder}
          className="h-8 pl-8 pr-8 text-xs"
        />
        {loading && (
          <Loader2 className="absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 animate-spin text-muted-foreground" />
        )}
      </div>

      {open && results.length > 0 && (
        <ul className="absolute z-50 mt-1 w-full overflow-hidden rounded-lg border bg-popover shadow-lg">
          {results.map((card) => (
            <li
              key={card.oracle_id}
              className="flex cursor-pointer items-center gap-2 px-2.5 py-1.5 text-xs transition-colors hover:bg-accent"
              onClick={() => pick(card)}
            >
              {card.image_url && (
                <Image
                  src={card.image_url}
                  alt={card.name}
                  width={20}
                  height={28}
                  className="rounded-[2px] object-cover"
                  unoptimized
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{card.name}</p>
                {card.type_line && (
                  <p className="truncate text-[10px] text-muted-foreground">
                    {card.type_line}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function TuningRig({
  constraints,
  themes,
  tuning,
  cardNameLookup,
  onChange,
}: TuningRigProps) {
  const [nameCache, setNameCache] = useState<Record<string, string>>({});

  const resolveName = (oracleId: string) =>
    nameCache[oracleId] ??
    cardNameLookup?.[oracleId] ??
    oracleId.slice(0, 8) + "\u2026";

  const budgetValue = constraints.budget ?? 2000;
  const budgetLabel = budgetValue >= 2000 ? "No limit" : `$${budgetValue}`;
  const powerBracket = constraints.power_bracket ?? 3;
  const pinnedIds = constraints.pinned_cards ?? [];
  const bannedIds = constraints.banned_cards ?? [];
  const allExcluded = new Set([...pinnedIds, ...bannedIds]);

  const handleBudget = (v: number | readonly number[]) => {
    const val = first(v);
    onChange({ ...constraints, budget: val >= 2000 ? undefined : val });
  };

  const handlePower = (bracket: number) => {
    onChange({ ...constraints, power_bracket: bracket });
  };

  const handleTheme = (theme: string, value: number) => {
    onChange({
      ...constraints,
      theme_weights: { ...constraints.theme_weights, [theme]: value },
    });
  };

  const pinCard = (card: CardInfo) => {
    setNameCache((prev) => ({ ...prev, [card.oracle_id]: card.name }));
    onChange({
      ...constraints,
      pinned_cards: [...pinnedIds, card.oracle_id],
    });
  };

  const unpinCard = (id: string) => {
    onChange({
      ...constraints,
      pinned_cards: pinnedIds.filter((x) => x !== id),
    });
  };

  const banCard = (card: CardInfo) => {
    setNameCache((prev) => ({ ...prev, [card.oracle_id]: card.name }));
    onChange({
      ...constraints,
      banned_cards: [...bannedIds, card.oracle_id],
    });
  };

  const unbanCard = (id: string) => {
    onChange({
      ...constraints,
      banned_cards: bannedIds.filter((x) => x !== id),
    });
  };

  return (
    <div className="space-y-5 p-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="chapter-title">Tuning Rig</h3>
        {tuning && (
          <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Loader2 className="size-3 animate-spin" />
            Tuning&hellip;
          </span>
        )}
      </div>

      {/* Budget */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-muted-foreground">
            Budget
          </span>
          <span className="text-xs font-semibold tabular-nums">
            {budgetLabel}
          </span>
        </div>
        <Slider
          min={50}
          max={2000}
          step={25}
          value={[budgetValue]}
          onValueChange={handleBudget}
        />
        <div className="flex justify-between text-[10px] text-muted-foreground/60">
          <span>$50</span>
          <span>No limit</span>
        </div>
      </section>

      <Separator />

      {/* Power Level */}
      <section className="space-y-2.5">
        <span className="text-xs font-medium text-muted-foreground">
          Power Level
        </span>
        <div className="grid grid-cols-5 gap-1">
          {([1, 2, 3, 4, 5] as const).map((n) => (
            <button
              key={n}
              onClick={() => handlePower(n)}
              className={cn(
                "rounded-md py-1.5 text-xs font-medium transition-all",
                n === powerBracket
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-secondary/50 text-muted-foreground hover:bg-secondary hover:text-foreground",
              )}
            >
              {n}
            </button>
          ))}
        </div>
        <p className="text-center text-[11px] font-medium text-muted-foreground">
          {POWER_LABELS[powerBracket]}
        </p>
      </section>

      {/* Theme Weights */}
      {themes && themes.length > 0 && (
        <>
          <Separator />
          <section className="space-y-3">
            <span className="text-xs font-medium text-muted-foreground">
              Theme Weights
            </span>
            {themes.map((theme) => {
              const value = constraints.theme_weights?.[theme] ?? 50;
              return (
                <div key={theme} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs">{theme}</span>
                    <span className="text-[10px] tabular-nums text-muted-foreground">
                      {value}
                    </span>
                  </div>
                  <Slider
                    min={0}
                    max={100}
                    step={5}
                    value={[value]}
                    onValueChange={(v) => handleTheme(theme, first(v))}
                  />
                </div>
              );
            })}
          </section>
        </>
      )}

      <Separator />

      {/* Pet Cards */}
      <section className="space-y-2.5">
        <span className="text-xs font-medium text-muted-foreground">
          Pet Cards
        </span>
        <CardSearchInput
          placeholder="Search cards to pin\u2026"
          exclude={allExcluded}
          onSelect={pinCard}
        />
        {pinnedIds.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {pinnedIds.map((id) => (
              <Badge
                key={id}
                variant="secondary"
                className="gap-1 border-primary/20 bg-primary/10 pr-1 text-[11px]"
              >
                <span className="max-w-[130px] truncate">
                  {resolveName(id)}
                </span>
                <button
                  onClick={() => unpinCard(id)}
                  className="ml-0.5 rounded-full p-0.5 transition-colors hover:bg-foreground/10"
                >
                  <X className="size-3" />
                </button>
              </Badge>
            ))}
          </div>
        )}
      </section>

      <Separator />

      {/* House Bans */}
      <section className="space-y-2.5">
        <span className="text-xs font-medium text-muted-foreground">
          House Bans
        </span>
        <CardSearchInput
          placeholder="Search cards to ban\u2026"
          exclude={allExcluded}
          onSelect={banCard}
        />
        {bannedIds.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {bannedIds.map((id) => (
              <Badge
                key={id}
                variant="secondary"
                className="gap-1 border-destructive/20 bg-destructive/10 pr-1 text-[11px]"
              >
                <span className="max-w-[130px] truncate">
                  {resolveName(id)}
                </span>
                <button
                  onClick={() => unbanCard(id)}
                  className="ml-0.5 rounded-full p-0.5 transition-colors hover:bg-foreground/10"
                >
                  <X className="size-3" />
                </button>
              </Badge>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
