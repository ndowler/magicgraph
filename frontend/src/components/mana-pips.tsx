import { cn } from "@/lib/utils";

type ManaColor = "W" | "U" | "B" | "R" | "G";

const MANA_META: Record<ManaColor, { label: string; classes: string }> = {
  W: {
    label: "White",
    // ivory with warm rim + faint cream glow
    classes:
      "bg-[oklch(0.94_0.06_90)] text-[oklch(0.28_0.04_80)] ring-[oklch(1_0_0_/_0.4)] shadow-[0_0_10px_-2px_oklch(0.94_0.06_90/0.5)]",
  },
  U: {
    label: "Blue",
    classes:
      "bg-[oklch(0.55_0.16_250)] text-[oklch(0.97_0.02_250)] ring-[oklch(0.7_0.16_250_/_0.5)] shadow-[0_0_10px_-2px_oklch(0.7_0.16_250/0.55)]",
  },
  B: {
    label: "Black",
    classes:
      "bg-[oklch(0.22_0.02_285)] text-[oklch(0.88_0.04_285)] ring-[oklch(0.6_0.04_285_/_0.4)] shadow-[0_0_10px_-2px_oklch(0.4_0.06_285/0.5)]",
  },
  R: {
    label: "Red",
    classes:
      "bg-[oklch(0.55_0.2_25)] text-[oklch(0.97_0.04_25)] ring-[oklch(0.7_0.2_25_/_0.5)] shadow-[0_0_10px_-2px_oklch(0.7_0.2_25/0.55)]",
  },
  G: {
    label: "Green",
    classes:
      "bg-[oklch(0.52_0.14_145)] text-[oklch(0.96_0.05_145)] ring-[oklch(0.7_0.14_145_/_0.5)] shadow-[0_0_10px_-2px_oklch(0.7_0.14_145/0.55)]",
  },
};

const SIZES = {
  sm: { box: "h-4 w-4 text-[8px]", showLabel: false },
  md: { box: "h-5 w-5 text-[10px]", showLabel: true },
  lg: { box: "h-6 w-6 text-[11px]", showLabel: true },
} as const;

interface ManaPipsProps {
  colors: string[];
  size?: keyof typeof SIZES;
  className?: string;
}

export function ManaPips({ colors, size = "md", className }: ManaPipsProps) {
  const cfg = SIZES[size];

  if (!colors || colors.length === 0) {
    return (
      <span
        className={cn(
          "inline-flex items-center justify-center rounded-full bg-muted ring-1 ring-border font-bold tabular-nums",
          cfg.box,
          className,
        )}
        title="Colorless"
        aria-label="Colorless"
      >
        C
      </span>
    );
  }

  return (
    <span className={cn("inline-flex gap-1", className)} aria-label={`Color identity: ${colors.join(", ")}`}>
      {colors.map((raw) => {
        const c = raw as ManaColor;
        const info = MANA_META[c];
        if (!info) return null;
        return (
          <span
            key={c}
            title={info.label}
            className={cn(
              "inline-flex items-center justify-center rounded-full font-bold tabular-nums ring-1",
              cfg.box,
              info.classes,
            )}
          >
            {cfg.showLabel ? c : ""}
          </span>
        );
      })}
    </span>
  );
}
