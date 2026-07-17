"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, History } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { listDecks } from "@/lib/api";
import { artCrop } from "@/lib/art";
import { isLoggedIn } from "@/lib/auth";
import { getRecentBuilds } from "@/lib/recent";

interface ResumeItem {
  key: string;
  href: string;
  title: string;
  subtitle: string;
  imageUrl: string | null;
}

function relativeDate(iso: string): string {
  const d = new Date(iso.includes("T") ? iso : `${iso.replace(" ", "T")}Z`);
  if (Number.isNaN(d.getTime())) return "";
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days}d ago`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/**
 * "Continue where you left off" strip for returning players.
 * Merges saved decks (when signed in) with locally remembered builds;
 * renders nothing for first-time visitors.
 */
export function WelcomeBack() {
  const [items, setItems] = useState<ResumeItem[] | null>(null);
  const [returning, setReturning] = useState(false);

  useEffect(() => {
    (async () => {
      const recents = getRecentBuilds();
      const authed = isLoggedIn();
      if (!authed && recents.length === 0) return;
      setReturning(true);

      const merged: ResumeItem[] = [];
      const seenCommanders = new Set<string>();
      if (authed) {
        try {
          const decks = await listDecks();
          decks.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
          for (const deck of decks.slice(0, 4)) {
            merged.push({
              key: `deck-${deck.id}`,
              href: `/deck/saved/${deck.id}`,
              title: deck.name,
              subtitle: `${deck.commander_name} · ${relativeDate(deck.updated_at)}`,
              imageUrl: deck.commander_image_url ?? null,
            });
            seenCommanders.add(deck.commander_name);
          }
        } catch {
          // stale token or API down — fall back to local recents
        }
      }
      for (const recent of recents) {
        if (merged.length >= 4) break;
        if (seenCommanders.has(recent.name)) continue;
        merged.push({
          key: `recent-${recent.name}`,
          href: `/deck/${encodeURIComponent(recent.name)}`,
          title: recent.name,
          subtitle: "Recent build — not saved",
          imageUrl: recent.image_url || null,
        });
      }
      if (merged.length === 0) setReturning(false);
      setItems(merged);
    })();
  }, []);

  if (!returning) return null;

  return (
    <section
      aria-label="Continue where you left off"
      className="mx-auto w-full max-w-6xl px-4 pt-8"
    >
      <div className="mb-3 flex items-center gap-3">
        <History className="size-3.5 text-rune" strokeWidth={1.5} aria-hidden />
        <h2 className="chapter-title m-0">Welcome back · pick up where you left off</h2>
        <span
          className="h-px flex-1 bg-gradient-to-r from-rune/30 to-transparent"
          aria-hidden
        />
        <Link
          href="/my-decks"
          className="flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          All decks
          <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {items === null
          ? Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-16 rounded-xl" />
            ))
          : items.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                className="group flex h-16 items-center gap-3 overflow-hidden rounded-xl border border-border bg-card/60 pr-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-rune/40 hover:glow-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <div className="relative h-full w-20 shrink-0 overflow-hidden">
                  {item.imageUrl ? (
                    <Image
                      src={artCrop(item.imageUrl)!}
                      alt=""
                      fill
                      sizes="80px"
                      className="object-cover transition-transform duration-300 group-hover:scale-105"
                      aria-hidden
                    />
                  ) : (
                    <div className="absolute inset-0 bg-gradient-to-br from-[oklch(0.26_0.05_160)] to-[oklch(0.18_0.015_170)]" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium leading-tight">
                    {item.title}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {item.subtitle}
                  </p>
                </div>
              </Link>
            ))}
      </div>
    </section>
  );
}
