import Image from "next/image";
import Link from "next/link";
import { Search, SlidersHorizontal, Network } from "lucide-react";
import { CommanderSearch } from "@/components/commander-search";
import { LandingChat } from "@/components/landing-chat";
import { WelcomeBack } from "@/components/welcome-back";
import { ManaPips } from "@/components/mana-pips";
import { artCrop } from "@/lib/art";
import { LEGENDS, type Legend } from "@/lib/legends";

export default function Home() {
  return (
    <div className="relative flex flex-1 flex-col">
      {/* ---- Returning players: resume strip (renders nothing on first visit) ---- */}
      <WelcomeBack />

      {/* ---- Cinematic hero ---- */}
      <section className="relative overflow-hidden">
        <HeroBackdrop />

        <main className="relative z-10 mx-auto flex min-h-[78dvh] w-full max-w-xl flex-col items-center justify-center gap-10 px-4 py-24 text-center">
          <div className="space-y-4">
            <div className="chapter-title">Chapter I &nbsp;·&nbsp; Summon</div>
            <h1 className="font-display text-6xl font-semibold tracking-tight sm:text-7xl">
              Tutor
            </h1>
            <p className="mx-auto max-w-md text-base leading-relaxed text-muted-foreground">
              Name your commander. The graph will hand you a tuned, explainable deck —
              and tell you exactly <span className="italic text-foreground/80">why</span> every card is in it.
            </p>
          </div>

          <CommanderSearch />

          <div className="relative flex w-full items-center justify-center py-1">
            <div className="rune-divider w-full" aria-hidden />
            <span className="absolute bg-background px-3 text-[10px] uppercase tracking-[0.25em] text-muted-foreground/80">
              or speak the incantation
            </span>
          </div>

          <LandingChat />
        </main>
      </section>

      {/* ---- Legend gallery ---- */}
      <section className="mx-auto w-full max-w-6xl px-4 pb-20">
        <div className="mb-6 flex items-center gap-3">
          <h2 className="chapter-title m-0">Or begin with a legend</h2>
          <span
            className="h-px flex-1 bg-gradient-to-r from-rune/30 to-transparent"
            aria-hidden
          />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {LEGENDS.slice(0, 12).map((legend) => (
            <LegendTile key={legend.name} legend={legend} />
          ))}
        </div>
      </section>

      {/* ---- How it works ---- */}
      <section className="mx-auto w-full max-w-6xl px-4 pb-24">
        <div className="mb-6 flex items-center gap-3">
          <h2 className="chapter-title m-0">The ritual</h2>
          <span
            className="h-px flex-1 bg-gradient-to-r from-rune/30 to-transparent"
            aria-hidden
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <RitualStep
            icon={<Search className="size-5 text-rune" strokeWidth={1.5} />}
            step="I"
            title="Summon"
            body="Name any of 2,000+ commanders and receive a legal 100-card list in seconds, balanced across ramp, draw, removal, and payoffs."
          />
          <RitualStep
            icon={<SlidersHorizontal className="size-5 text-rune" strokeWidth={1.5} />}
            step="II"
            title="Tune"
            body="Set a budget, pick a power bracket, weight your themes, pin your pet cards. The deck rebuilds live around every constraint."
          />
          <RitualStep
            icon={<Network className="size-5 text-rune" strokeWidth={1.5} />}
            step="III"
            title="Understand"
            body="Every card explains itself — synergy scores, combo lines, and swap suggestions grounded in real deck data, not guesswork."
          />
        </div>
      </section>
    </div>
  );
}

/** Two slow, counter-drifting rows of commander art, heavily veiled. */
function HeroBackdrop() {
  const rowA = LEGENDS.slice(0, 9);
  const rowB = LEGENDS.slice(9, 18);
  return (
    <div className="absolute inset-0 overflow-hidden" aria-hidden>
      <div className="flex -rotate-2 scale-110 flex-col justify-center gap-4 py-10 opacity-50">
        <MarqueeRow legends={rowA} direction="left" />
        <MarqueeRow legends={rowB} direction="right" />
        <MarqueeRow legends={[...rowA].reverse()} direction="left" />
      </div>
      <div className="hero-veil absolute inset-0" />
    </div>
  );
}

function MarqueeRow({
  legends,
  direction,
}: {
  legends: Legend[];
  direction: "left" | "right";
}) {
  return (
    <div
      className={`flex w-max gap-4 ${
        direction === "left" ? "animate-marquee-left" : "animate-marquee-right"
      }`}
    >
      {[...legends, ...legends].map((legend, i) => (
        <div
          key={`${legend.name}-${i}`}
          className="relative h-28 w-48 shrink-0 overflow-hidden rounded-xl border border-white/5 sm:h-32 sm:w-56"
        >
          <Image
            src={artCrop(legend.image)!}
            alt=""
            fill
            sizes="224px"
            className="object-cover"
            unoptimized
          />
        </div>
      ))}
    </div>
  );
}

function LegendTile({ legend }: { legend: Legend }) {
  return (
    <Link
      href={`/deck/${encodeURIComponent(legend.name)}`}
      className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-border transition-all duration-200 hover:-translate-y-0.5 hover:border-rune/40 hover:glow-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <Image
        src={artCrop(legend.image)!}
        alt={legend.name}
        fill
        sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
        className="object-cover transition-transform duration-300 group-hover:scale-105"
      />
      <div className="banner-scrim absolute inset-0" />
      <div className="absolute inset-x-0 bottom-0 p-3">
        <ManaPips colors={legend.colors} size="sm" className="mb-1.5" />
        <p className="font-display text-sm font-semibold leading-tight drop-shadow-sm">
          {legend.name}
        </p>
        <p className="mt-0.5 text-[11px] leading-snug text-foreground/70">
          {legend.tagline}
        </p>
      </div>
    </Link>
  );
}

function RitualStep({
  icon,
  step,
  title,
  body,
}: {
  icon: React.ReactNode;
  step: string;
  title: string;
  body: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card/60 p-5 backdrop-blur-sm">
      <div className="mb-3 flex items-center gap-3">
        {icon}
        <span className="chapter-title m-0">
          {step} · {title}
        </span>
      </div>
      <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
    </div>
  );
}
