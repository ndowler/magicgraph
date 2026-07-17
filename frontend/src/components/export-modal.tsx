"use client";

import { useState, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Check,
  ClipboardCopy,
  Download,
  FileText,
  Loader2,
  Save,
} from "lucide-react";
import { exportDeck, saveDeck } from "@/lib/api";
import { isLoggedIn } from "@/lib/auth";
import type { Deck, ExportFormat, ExportResponse } from "@/lib/types";

interface ExportModalProps {
  deck: Deck;
  onSaved?: (deckId: number) => void;
}

type CopyState = "idle" | "copied";
type SaveState = "idle" | "saving" | "saved" | "error";

export function ExportModal({ deck, onSaved }: ExportModalProps) {
  const [activeFormat, setActiveFormat] = useState<ExportFormat>("text");
  const [exports, setExports] = useState<Record<string, ExportResponse>>({});
  const [loading, setLoading] = useState<Record<string, boolean>>({});
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deckName, setDeckName] = useState(
    () => `${deck.commander.name} Deck`,
  );
  const [showAuthHint, setShowAuthHint] = useState(false);

  const fetchExport = useCallback(
    async (format: ExportFormat) => {
      if (exports[format] || loading[format]) return;

      setLoading((prev) => ({ ...prev, [format]: true }));
      try {
        const cards = deck.cards.map((c) => ({
          oracle_id: c.oracle_id,
          name: c.name,
          slot_category: c.slot_category,
          score: c.score,
          explanation: c.explanation,
        }));
        const result = await exportDeck(deck.commander.name, cards, format);
        setExports((prev) => ({ ...prev, [format]: result }));
      } catch {
        setExports((prev) => ({
          ...prev,
          [format]: {
            content: "Failed to generate export. Please try again.",
            filename: "error.txt",
            format,
          },
        }));
      } finally {
        setLoading((prev) => ({ ...prev, [format]: false }));
      }
    },
    [deck, exports, loading],
  );

  const handleTabChange = useCallback(
    (value: string | number | null) => {
      if (typeof value !== "string") return;
      const fmt = value as ExportFormat;
      setActiveFormat(fmt);
      setCopyState("idle");
      fetchExport(fmt);
    },
    [fetchExport],
  );

  const handleCopy = useCallback(async () => {
    const exported = exports[activeFormat];
    if (!exported) return;

    await navigator.clipboard.writeText(exported.content);
    setCopyState("copied");
    setTimeout(() => setCopyState("idle"), 2000);
  }, [activeFormat, exports]);

  const handleDownload = useCallback(() => {
    const exported = exports[activeFormat];
    if (!exported) return;

    const blob = new Blob([exported.content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = exported.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [activeFormat, exports]);

  const handleSave = useCallback(async () => {
    if (!isLoggedIn()) {
      setShowAuthHint(true);
      return;
    }
    if (!deckName.trim()) return;

    setSaveState("saving");
    setSaveError(null);
    try {
      const cards = deck.cards.map((c) => ({
        oracle_id: c.oracle_id,
        name: c.name,
        score: c.score,
        slot_category: c.slot_category,
        explanation: c.explanation,
      }));
      const saved = await saveDeck(
        deckName.trim(),
        deck.commander.oracle_id,
        cards,
        deck.constraints as Record<string, unknown> | null,
      );
      setSaveState("saved");
      onSaved?.(saved.id);
    } catch (err) {
      setSaveState("error");
      setSaveError(
        err instanceof Error ? err.message : "Failed to save deck",
      );
    }
  }, [deck, deckName, onSaved]);

  const handleOpen = useCallback(() => {
    fetchExport("text");
  }, [fetchExport]);

  const currentExport = exports[activeFormat];
  const isLoading = loading[activeFormat];

  return (
    <Dialog onOpenChange={(open) => open && handleOpen()}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <FileText className="mr-1.5 size-4" />
        Export
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Export Deck</DialogTitle>
          <DialogDescription>
            {deck.commander.name} &mdash; {deck.cards.length + 1} cards
          </DialogDescription>
        </DialogHeader>

        <Tabs
          defaultValue="text"
          onValueChange={handleTabChange}
        >
          <TabsList>
            <TabsTrigger value="text">Plain Text</TabsTrigger>
            <TabsTrigger value="moxfield">Moxfield</TabsTrigger>
            <TabsTrigger value="archidekt">Archidekt</TabsTrigger>
          </TabsList>

          {(["text", "moxfield", "archidekt"] as ExportFormat[]).map((fmt) => (
            <TabsContent key={fmt} value={fmt} className="mt-3">
              {loading[fmt] ? (
                <div className="flex h-48 items-center justify-center">
                  <Loader2 className="size-5 animate-spin text-muted-foreground" />
                </div>
              ) : exports[fmt] ? (
                <pre className="max-h-64 overflow-auto rounded-lg border bg-muted/50 p-3 text-xs leading-relaxed">
                  {exports[fmt].content}
                </pre>
              ) : (
                <div className="flex h-48 items-center justify-center text-sm text-muted-foreground">
                  Switch to this tab to generate export
                </div>
              )}
            </TabsContent>
          ))}
        </Tabs>

        {/* Copy + Download actions */}
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={handleCopy}
            disabled={!currentExport || isLoading}
          >
            {copyState === "copied" ? (
              <>
                <Check className="mr-1.5 size-3.5" />
                Copied!
              </>
            ) : (
              <>
                <ClipboardCopy className="mr-1.5 size-3.5" />
                Copy to Clipboard
              </>
            )}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={handleDownload}
            disabled={!currentExport || isLoading}
          >
            <Download className="mr-1.5 size-3.5" />
            Download
          </Button>
        </div>

        {/* Save deck section */}
        <DialogFooter className="flex-col gap-3 sm:flex-col">
          <div className="flex w-full items-center gap-2">
            <Input
              placeholder="Deck name"
              value={deckName}
              onChange={(e) => {
                setDeckName(e.target.value);
                if (saveState !== "idle") setSaveState("idle");
              }}
              className="flex-1"
            />
            <Button
              size="sm"
              onClick={handleSave}
              disabled={
                saveState === "saving" ||
                saveState === "saved" ||
                !deckName.trim()
              }
            >
              {saveState === "saving" ? (
                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
              ) : saveState === "saved" ? (
                <Check className="mr-1.5 size-3.5" />
              ) : (
                <Save className="mr-1.5 size-3.5" />
              )}
              {saveState === "saving"
                ? "Saving..."
                : saveState === "saved"
                  ? "Saved!"
                  : "Save Deck"}
            </Button>
          </div>
          {showAuthHint && (
            <p className="text-xs text-amber-500">
              Sign in to save decks. Use the Sign In button in the top bar.
            </p>
          )}
          {saveError && (
            <p className="text-xs text-destructive">{saveError}</p>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
