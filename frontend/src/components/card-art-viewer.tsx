"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, Loader2, Palette } from "lucide-react";
import { fetchCardPrints, type CardPrint } from "@/lib/scryfall";

interface CardArtViewerProps {
  oracleId: string;
  name: string;
  /** The deck's stored scan, shown until printings load and if none exist. */
  fallbackImageUrl?: string | null;
}

/** Scroll distance that must accumulate before advancing one printing. */
const WHEEL_STEP = 40;

export function CardArtViewer({
  oracleId,
  name,
  fallbackImageUrl,
}: CardArtViewerProps) {
  // Prints are stored keyed by the card they belong to, so switching cards
  // derives an empty/loading state during render instead of resetting via
  // setState inside the effect (which would cascade renders).
  const [loaded, setLoaded] = useState<{
    oracleId: string;
    prints: CardPrint[];
  } | null>(null);
  const [index, setIndex] = useState(0);
  const wheelAccum = useRef(0);
  const frameRef = useRef<HTMLDivElement>(null);

  const ready = loaded?.oracleId === oracleId;
  const prints = ready ? loaded!.prints : [];
  const loading = !ready;

  // Load every printing whenever a different card is opened.
  useEffect(() => {
    let cancelled = false;
    fetchCardPrints(oracleId)
      .then((result) => {
        if (cancelled) return;
        // Start on the printing that matches the deck's stored art so the
        // modal opens on the art the user already saw in the grid.
        const stored = result.findIndex((p) => p.imageUrl === fallbackImageUrl);
        setIndex(stored >= 0 ? stored : 0);
        setLoaded({ oracleId, prints: result });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ oracleId, prints: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [oracleId, fallbackImageUrl]);

  const count = prints.length;
  const step = useCallback(
    (dir: number) => {
      if (count === 0) return;
      setIndex((i) => (i + dir + count) % count);
    },
    [count],
  );

  // Scrolling over the card cycles through printings. Wheel events are passive
  // by default, so attach a native non-passive listener to call preventDefault
  // and stop the modal body from scrolling underneath.
  useEffect(() => {
    const el = frameRef.current;
    if (!el || count <= 1) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      wheelAccum.current += e.deltaY;
      while (Math.abs(wheelAccum.current) >= WHEEL_STEP) {
        step(wheelAccum.current > 0 ? 1 : -1);
        wheelAccum.current += wheelAccum.current > 0 ? -WHEEL_STEP : WHEEL_STEP;
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [count, step]);

  const current = prints[index];
  const imageUrl = current?.imageUrl ?? fallbackImageUrl ?? null;
  const hasAlternatives = count > 1;

  return (
    <div className="flex w-full max-w-[420px] flex-col items-center gap-3">
      <div
        ref={frameRef}
        tabIndex={hasAlternatives ? 0 : -1}
        role={hasAlternatives ? "group" : undefined}
        aria-label={hasAlternatives ? `${name} — printing ${index + 1} of ${count}` : undefined}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") {
            e.preventDefault();
            step(-1);
          } else if (e.key === "ArrowRight") {
            e.preventDefault();
            step(1);
          }
        }}
        className="group relative w-full rounded-xl outline-none ring-rune/50 focus-visible:ring-2"
      >
        {imageUrl ? (
          <Image
            src={imageUrl}
            alt={
              current
                ? `${name} — ${current.setName} art`
                : name
            }
            width={488}
            height={680}
            priority
            className="h-auto w-full rounded-xl border border-rune/30 shadow-[0_20px_60px_-20px_oklch(0.05_0_0/0.8)] transition-opacity"
          />
        ) : (
          <div className="flex aspect-[488/680] w-full items-center justify-center rounded-xl border border-border bg-muted text-sm text-muted-foreground">
            No image
          </div>
        )}

        {loading && (
          <div className="absolute right-2 top-2 rounded-full bg-black/50 p-1.5 backdrop-blur">
            <Loader2 className="size-3.5 animate-spin text-white" aria-hidden />
          </div>
        )}

        {hasAlternatives && (
          <>
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label="Previous printing"
              className="absolute left-1.5 top-1/2 -translate-y-1/2 rounded-full bg-black/45 p-1.5 text-white opacity-0 backdrop-blur transition-opacity hover:bg-black/70 focus-visible:opacity-100 group-hover:opacity-100"
            >
              <ChevronLeft className="size-5" />
            </button>
            <button
              type="button"
              onClick={() => step(1)}
              aria-label="Next printing"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full bg-black/45 p-1.5 text-white opacity-0 backdrop-blur transition-opacity hover:bg-black/70 focus-visible:opacity-100 group-hover:opacity-100"
            >
              <ChevronRight className="size-5" />
            </button>
          </>
        )}
      </div>

      {hasAlternatives && (
        <div className="flex w-full flex-col items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs text-white/70">
            <Palette className="size-3.5" aria-hidden />
            <span className="truncate">
              {current?.setName}
              {current?.artist ? ` · ${current.artist}` : ""}
            </span>
            <span className="tabular-nums text-white/50">
              {index + 1}/{count}
            </span>
          </div>
          {/* Dots for a handful of printings; a slim progress bar once there
              are too many for dots to stay legible (some cards have 100+). */}
          {count <= 24 ? (
            <div className="flex max-w-full flex-wrap justify-center gap-1.5">
              {prints.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={`Show ${p.setName} printing`}
                  aria-current={i === index}
                  className={`size-1.5 rounded-full transition-all ${
                    i === index
                      ? "scale-125 bg-rune"
                      : "bg-white/25 hover:bg-white/50"
                  }`}
                />
              ))}
            </div>
          ) : (
            <div className="h-1 w-32 overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-rune transition-all"
                style={{ width: `${((index + 1) / count) * 100}%` }}
              />
            </div>
          )}
          <p className="text-[11px] text-white/40">Scroll or use ← → to browse art</p>
        </div>
      )}
    </div>
  );
}
