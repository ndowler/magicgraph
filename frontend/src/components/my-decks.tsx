"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { BookOpen, Trash2 } from "lucide-react";
import { AuthModal } from "@/components/auth-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { deleteDeck, listDecks } from "@/lib/api";
import { artCrop } from "@/lib/art";
import { isLoggedIn } from "@/lib/auth";
import type { DeckSummary } from "@/lib/types";

function formatDate(iso: string): string {
  const d = new Date(iso.includes("T") ? iso : `${iso.replace(" ", "T")}Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function MyDecks() {
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  const [decks, setDecks] = useState<DeckSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setDecks(await listDecks());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load decks");
    }
  }, []);

  useEffect(() => {
    const authed = isLoggedIn();
    setLoggedIn(authed);
    if (authed) load();
  }, [load]);

  const handleDelete = useCallback(
    async (deck: DeckSummary) => {
      if (!window.confirm(`Delete "${deck.name}"? This cannot be undone.`)) {
        return;
      }
      setDeletingId(deck.id);
      try {
        await deleteDeck(deck.id);
        setDecks((prev) => prev?.filter((d) => d.id !== deck.id) ?? prev);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to delete deck");
      } finally {
        setDeletingId(null);
      }
    },
    [],
  );

  if (loggedIn === null) {
    return <LoadingGrid />;
  }

  if (!loggedIn) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-border py-16 text-center">
        <BookOpen className="size-8 text-muted-foreground" />
        <div>
          <p className="font-medium">Your library awaits</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Sign in to save decks and revisit them anytime.
          </p>
        </div>
        <AuthModal
          onSuccess={() => {
            setLoggedIn(true);
            load();
          }}
        />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-destructive">{error}</p>
        <Button variant="outline" size="sm" onClick={load}>
          Retry
        </Button>
      </div>
    );
  }

  if (!decks) {
    return <LoadingGrid />;
  }

  if (decks.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-border py-16 text-center">
        <BookOpen className="size-8 text-muted-foreground" />
        <div>
          <p className="font-medium">No decks saved yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Build a deck and hit Save — it will show up here.
          </p>
        </div>
        <Button variant="outline" size="sm" render={<Link href="/" />}>
          Build a deck
        </Button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {decks.map((deck) => (
        <div
          key={deck.id}
          className="group relative overflow-hidden rounded-xl border border-border bg-card/80 transition-all duration-200 hover:-translate-y-0.5 hover:border-rune/40 hover:glow-card-hover"
        >
          <Link href={`/deck/saved/${deck.id}`} className="block">
            {/* Commander art banner */}
            <div className="relative h-28 overflow-hidden">
              {deck.commander_image_url ? (
                <Image
                  src={artCrop(deck.commander_image_url)!}
                  alt=""
                  fill
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  className="object-cover object-[center_25%] transition-transform duration-300 group-hover:scale-105"
                  aria-hidden
                />
              ) : (
                <div className="absolute inset-0 bg-gradient-to-br from-[oklch(0.26_0.05_160)] to-[oklch(0.18_0.015_170)]" />
              )}
              <div className="banner-scrim absolute inset-0" aria-hidden />
              <div className="absolute inset-x-0 bottom-0 px-4 pb-2">
                <h2 className="font-display truncate text-lg font-semibold leading-tight drop-shadow-sm">
                  {deck.name}
                </h2>
              </div>
            </div>
            <div className="px-4 py-3">
              <p className="truncate text-sm text-muted-foreground">
                {deck.commander_name}
              </p>
              <div className="mt-2 flex items-center gap-2">
                <Badge variant="secondary" className="text-[10px]">
                  {deck.card_count + 1} cards
                </Badge>
                <span className="text-xs text-muted-foreground">
                  {formatDate(deck.updated_at)}
                </span>
              </div>
            </div>
          </Link>
          <button
            onClick={() => handleDelete(deck)}
            disabled={deletingId === deck.id}
            className="absolute right-2 top-2 rounded-md bg-black/40 p-1.5 text-foreground/70 opacity-0 backdrop-blur-sm transition-opacity hover:bg-destructive/20 hover:text-destructive focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-50"
            aria-label={`Delete ${deck.name}`}
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

function LoadingGrid() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <Skeleton key={i} className="h-48 rounded-xl" />
      ))}
    </div>
  );
}
