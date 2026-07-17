"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { BuyCardButton } from "@/components/buy-button";
import { api } from "@/lib/api";
import type {
  CategoryCount,
  DeckCard,
  Diagnosis,
  DoctorResponse,
  ManaCurveEntry,
} from "@/lib/types";

interface DeckDoctorProps {
  commanderOracleId: string;
  cards: DeckCard[];
}

const severityConfig: Record<
  Diagnosis["severity"],
  { color: string; icon: string; badge: string }
> = {
  info: {
    color: "text-blue-400",
    icon: "ℹ",
    badge: "bg-blue-500/10 text-blue-400 border-blue-500/20",
  },
  warning: {
    color: "text-yellow-400",
    icon: "⚠",
    badge: "bg-yellow-500/10 text-yellow-400 border-yellow-500/20",
  },
  critical: {
    color: "text-red-400",
    icon: "✖",
    badge: "bg-red-500/10 text-red-400 border-red-500/20",
  },
};

function ManaCurveChart({ data }: { data: ManaCurveEntry[] }) {
  const maxCount = Math.max(...data.map((d) => d.count), 1);

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">Mana Curve</h3>
      <div className="flex items-end gap-1.5" style={{ height: 80 }}>
        {data.map((entry) => {
          const height = maxCount > 0 ? (entry.count / maxCount) * 100 : 0;
          return (
            <div key={entry.cmc} className="flex flex-1 flex-col items-center gap-1">
              <span className="text-[10px] text-muted-foreground">
                {entry.count > 0 ? entry.count : ""}
              </span>
              <div
                className="w-full rounded-t bg-gradient-to-t from-violet-600 to-violet-400 transition-all duration-300"
                style={{ height: `${height}%`, minHeight: entry.count > 0 ? 4 : 0 }}
              />
              <span className="text-[10px] text-muted-foreground">
                {entry.cmc === 7 ? "7+" : entry.cmc}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CategoryBenchmarks({ data }: { data: CategoryCount[] }) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">Category Benchmarks</h3>
      <div className="space-y-2">
        {data.map((cat) => {
          const maxDisplay = Math.max(cat.target * 1.5, cat.count, 1);
          const countPct = Math.min((cat.count / maxDisplay) * 100, 100);
          const targetPct = Math.min((cat.target / maxDisplay) * 100, 100);
          const isLow = cat.count < cat.target * 0.8;
          const isHigh = cat.count > cat.target * 1.3;
          const barColor = isLow
            ? "bg-red-500/80"
            : isHigh
              ? "bg-yellow-500/80"
              : "bg-emerald-500/80";

          return (
            <div key={cat.category} className="space-y-0.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">{cat.category}</span>
                <span className="font-medium tabular-nums">
                  {cat.count}
                  <span className="text-muted-foreground">/{cat.target}</span>
                </span>
              </div>
              <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={`absolute inset-y-0 left-0 rounded-full transition-all duration-300 ${barColor}`}
                  style={{ width: `${countPct}%` }}
                />
                <div
                  className="absolute inset-y-0 w-0.5 bg-foreground/40"
                  style={{ left: `${targetPct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DiagnosticsList({ diagnostics }: { diagnostics: Diagnosis[] }) {
  if (diagnostics.length === 0) return null;

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">Diagnostics</h3>
      <ul className="space-y-3">
        {diagnostics.map((d, i) => {
          const config = severityConfig[d.severity];
          return (
            <li key={i} className="rounded-md border border-border/50 p-3">
              <div className="flex items-start gap-2">
                <span className={`mt-0.5 text-sm ${config.color}`}>
                  {config.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${config.badge}`}>
                      {d.severity}
                    </span>
                    <span className="text-xs font-medium">{d.category}</span>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {d.message}
                  </p>
                  {d.suggested_fix && (
                    <div className="mt-2 flex items-center gap-1.5 rounded bg-muted/50 px-2 py-1.5">
                      <span className="text-xs text-emerald-400">↑</span>
                      <span className="min-w-0 flex-1 text-xs">
                        Add{" "}
                        <span className="font-medium text-foreground">
                          {d.suggested_fix.name}
                        </span>
                        {" — "}
                        <span className="text-muted-foreground">
                          {d.suggested_fix.reason}
                        </span>
                      </span>
                      <BuyCardButton
                        cardName={d.suggested_fix.name}
                        label="Buy"
                        variant="ghost"
                        size="xs"
                        className="shrink-0"
                      />
                    </div>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function DeckDoctor({ commanderOracleId, cards }: DeckDoctorProps) {
  const [data, setData] = useState<DoctorResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runDiagnostics = useCallback(async () => {
    if (!commanderOracleId || cards.length === 0) return;

    setLoading(true);
    setError(null);
    try {
      const slotCategories: Record<string, string> = {};
      for (const card of cards) {
        if (card.slot_category) {
          slotCategories[card.oracle_id] = card.slot_category;
        }
      }

      const result = await api.post<DoctorResponse>("/deck/doctor", {
        commander_oracle_id: commanderOracleId,
        deck_oracle_ids: cards.map((c) => c.oracle_id),
        slot_categories:
          Object.keys(slotCategories).length > 0 ? slotCategories : undefined,
      });
      setData(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to run diagnostics");
    } finally {
      setLoading(false);
    }
  }, [commanderOracleId, cards]);

  useEffect(() => {
    runDiagnostics();
  }, [runDiagnostics]);

  const criticalCount = data?.diagnostics.filter(
    (d) => d.severity === "critical",
  ).length ?? 0;
  const warningCount = data?.diagnostics.filter(
    (d) => d.severity === "warning",
  ).length ?? 0;

  return (
    <div className="space-y-5 rounded-lg border p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Deck Doctor</h2>
        {data && (
          <div className="flex gap-1.5">
            {criticalCount > 0 && (
              <Badge className="bg-red-500/10 text-red-400 border-red-500/20 text-[10px]">
                {criticalCount} critical
              </Badge>
            )}
            {warningCount > 0 && (
              <Badge className="bg-yellow-500/10 text-yellow-400 border-yellow-500/20 text-[10px]">
                {warningCount} warning{warningCount !== 1 ? "s" : ""}
              </Badge>
            )}
            {criticalCount === 0 && warningCount === 0 && (
              <Badge className="bg-emerald-500/10 text-emerald-400 border-emerald-500/20 text-[10px]">
                healthy
              </Badge>
            )}
          </div>
        )}
      </div>

      {loading && (
        <div className="flex items-center gap-2 py-4">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-violet-400 border-t-transparent" />
          <span className="text-sm text-muted-foreground">
            Running diagnostics...
          </span>
        </div>
      )}

      {error && (
        <p className="text-sm text-red-400">{error}</p>
      )}

      {!loading && !error && !data && (
        <p className="text-sm text-muted-foreground">
          Build a deck to see diagnostics.
        </p>
      )}

      {data && !loading && (
        <>
          <ManaCurveChart data={data.mana_curve} />
          <div className="h-px bg-border" />
          <CategoryBenchmarks data={data.category_counts} />
          <div className="h-px bg-border" />
          <DiagnosticsList diagnostics={data.diagnostics} />
        </>
      )}
    </div>
  );
}
