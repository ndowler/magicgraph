"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Search, Loader2, Plus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { CATEGORY_ORDER } from "@/components/deck-grid";

/** Card shape returned by /commanders/search (with commanders_only=false). */
export interface CardSearchResult {
  oracle_id: string;
  name: string;
  type_line?: string;
  image_url?: string;
  cmc?: number;
  color_identity?: string;
}

interface AddCardDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Category pre-selected when the dialog opens (defaults to the first). */
  initialCategory?: string;
  /** Oracle ids already in the deck (plus the commander) — excluded from results. */
  existingOracleIds: Set<string>;
  onAdd: (card: CardSearchResult, category: string) => void;
}

export function AddCardDialog({
  open,
  onOpenChange,
  initialCategory,
  existingOracleIds,
  onAdd,
}: AddCardDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md gap-0 overflow-hidden p-0">
        {/* Remount on each open so category/query reset to a clean state. */}
        {open && (
          <AddCardBody
            initialCategory={initialCategory}
            existingOracleIds={existingOracleIds}
            onAdd={onAdd}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

interface AddCardBodyProps {
  initialCategory?: string;
  existingOracleIds: Set<string>;
  onAdd: (card: CardSearchResult, category: string) => void;
  onClose: () => void;
}

function AddCardBody({
  initialCategory,
  existingOracleIds,
  onAdd,
  onClose,
}: AddCardBodyProps) {
  const [category, setCategory] = useState(initialCategory ?? CATEGORY_ORDER[0]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CardSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const search = useCallback(
    async (q: string) => {
      if (q.length < 2) {
        setResults([]);
        return;
      }
      setLoading(true);
      try {
        const data = await api.get<CardSearchResult[]>(
          `/commanders/search?q=${encodeURIComponent(q)}&limit=8&commanders_only=false`,
        );
        setResults(data.filter((c) => !existingOracleIds.has(c.oracle_id)));
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    },
    [existingOracleIds],
  );

  const handleInput = (val: string) => {
    setQuery(val);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => search(val), 200);
  };

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const pick = (card: CardSearchResult) => {
    onAdd(card, category);
    onClose();
  };

  return (
    <>
      <DialogHeader className="border-b border-border px-5 py-4">
          <DialogTitle className="font-display text-lg">Add a card</DialogTitle>
          <DialogDescription className="text-xs">
            Pick a category, then search for any card to add it to your deck.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 px-5 py-4">
          {/* Category picker */}
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">
              Category
            </p>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORY_ORDER.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                    cat === category
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "bg-secondary/50 text-muted-foreground hover:bg-secondary hover:text-foreground",
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Card search */}
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">
              Card
            </p>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => handleInput(e.target.value)}
                placeholder={`Search cards to add to ${category}…`}
                className="h-9 pl-8 pr-8 text-sm"
                autoFocus
              />
              {loading && (
                <Loader2 className="absolute right-2.5 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
              )}
            </div>

            {results.length > 0 && (
              <ul className="mt-2 max-h-64 overflow-y-auto rounded-lg border">
                {results.map((card) => (
                  <li key={card.oracle_id}>
                    <button
                      type="button"
                      onClick={() => pick(card)}
                      className="flex w-full items-center gap-2.5 px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-accent"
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
                        <p className="truncate font-medium">{card.name}</p>
                        {card.type_line && (
                          <p className="truncate text-[11px] text-muted-foreground">
                            {card.type_line}
                          </p>
                        )}
                      </div>
                      <Plus className="size-4 shrink-0 text-rune" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {query.length >= 2 && !loading && results.length === 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                No cards found. Cards already in your deck are hidden.
              </p>
            )}
          </div>
        </div>
    </>
  );
}
