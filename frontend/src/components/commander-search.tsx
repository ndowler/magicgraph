"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Search, Sparkles, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ManaPips } from "@/components/mana-pips";
import { api } from "@/lib/api";
import type { Commander } from "@/lib/types";

export function CommanderSearch() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Commander[]>([]);
  const [loading, setLoading] = useState(false);
  const [surpriseLoading, setSurpriseLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [open, setOpen] = useState(false);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const search = useCallback(async (q: string) => {
    if (q.length < 2) {
      setResults([]);
      setOpen(false);
      return;
    }
    setLoading(true);
    try {
      const data = await api.get<Commander[]>(
        `/commanders/search?q=${encodeURIComponent(q)}&limit=8`,
      );
      setResults(data);
      setOpen(data.length > 0);
      setActiveIndex(-1);
    } catch {
      setResults([]);
      setOpen(false);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleInputChange = (value: string) => {
    setQuery(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => search(value), 200);
  };

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const selectCommander = (name: string) => {
    setOpen(false);
    setQuery(name);
    router.push(`/deck/${encodeURIComponent(name)}`);
  };

  const surprise = async () => {
    setSurpriseLoading(true);
    try {
      const data = await api.get<Commander>("/commanders/random");
      selectCommander(data.name);
    } catch {
      setSurpriseLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open || results.length === 0) {
      if (e.key === "Enter" && query.length >= 2) {
        search(query);
      }
      return;
    }

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActiveIndex((prev) =>
          prev < results.length - 1 ? prev + 1 : 0,
        );
        break;
      case "ArrowUp":
        e.preventDefault();
        setActiveIndex((prev) =>
          prev > 0 ? prev - 1 : results.length - 1,
        );
        break;
      case "Enter":
        e.preventDefault();
        if (activeIndex >= 0 && activeIndex < results.length) {
          selectCommander(results[activeIndex].name);
        }
        break;
      case "Escape":
        setOpen(false);
        setActiveIndex(-1);
        break;
    }
  };

  useEffect(() => {
    if (activeIndex >= 0 && listRef.current) {
      const item = listRef.current.children[activeIndex] as HTMLElement;
      item?.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        listRef.current &&
        !listRef.current.contains(target) &&
        inputRef.current &&
        !inputRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const parseColorIdentity = (ci: string | string[]): string[] => {
    if (Array.isArray(ci)) return ci;
    if (!ci) return [];
    return ci.split(",").filter(Boolean);
  };

  return (
    <div className="relative w-full space-y-4">
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={inputRef}
          type="search"
          placeholder="Who's your commander?"
          value={query}
          onChange={(e) => handleInputChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => results.length > 0 && setOpen(true)}
          className="h-14 rounded-xl border-border bg-card/60 pl-12 pr-10 text-base backdrop-blur-sm transition-shadow placeholder:text-muted-foreground/60 focus:glow-arcane md:text-lg"
          autoFocus
          role="combobox"
          aria-expanded={open}
          aria-controls="commander-results"
          aria-activedescendant={
            activeIndex >= 0 ? `commander-option-${activeIndex}` : undefined
          }
        />
        {loading && (
          <Loader2 className="absolute right-4 top-1/2 size-5 -translate-y-1/2 animate-spin text-muted-foreground" />
        )}
      </div>

      {open && results.length > 0 && (
        <ul
          ref={listRef}
          id="commander-results"
          role="listbox"
          className="absolute z-50 mt-1 w-full overflow-hidden rounded-xl border border-border bg-popover/95 shadow-2xl backdrop-blur-md"
        >
          {results.map((c, i) => (
            <li
              key={c.oracle_id}
              id={`commander-option-${i}`}
              role="option"
              aria-selected={i === activeIndex}
              className={`flex cursor-pointer items-center gap-3 px-3 py-2.5 transition-colors ${
                i === activeIndex
                  ? "bg-accent text-accent-foreground"
                  : "hover:bg-accent/50"
              }`}
              onClick={() => selectCommander(c.name)}
              onMouseEnter={() => setActiveIndex(i)}
            >
              {c.image_url && (
                <Image
                  src={c.image_url}
                  alt=""
                  width={32}
                  height={44}
                  className="h-auto rounded-sm border border-rune/20 object-cover"
                  unoptimized
                />
              )}
              <div className="flex flex-1 flex-col gap-0.5 overflow-hidden">
                <span className="truncate text-sm font-medium">
                  {c.name}
                </span>
                <span className="truncate text-xs italic text-muted-foreground">
                  {c.type_line}
                </span>
              </div>
              <ManaPips
                colors={parseColorIdentity(c.color_identity)}
                size="sm"
              />
            </li>
          ))}
        </ul>
      )}

      <Button
        variant="outline"
        size="lg"
        onClick={surprise}
        disabled={surpriseLoading}
        className="w-full gap-2 border-rune/40 bg-transparent text-rune hover:border-rune/70 hover:bg-rune/5 hover:text-rune"
      >
        {surpriseLoading ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <Sparkles className="size-4" />
        )}
        {surpriseLoading ? "Drawing a spicy general..." : "Surprise me with a spicy general"}
      </Button>
    </div>
  );
}
