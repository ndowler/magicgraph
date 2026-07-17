"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import type { ChatApiResponse } from "@/lib/types";
import { Wand2, Loader2, Send } from "lucide-react";

const QUICK_PROMPTS = [
  "Build me a goblin tribal deck",
  "I want a budget $50 lifegain deck",
  "Surprise me with something spicy",
];

export function LandingChat() {
  const router = useRouter();
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [response, setResponse] = useState<string | null>(null);

  const handleSubmit = async (text: string) => {
    if (!text.trim() || isLoading) return;
    setIsLoading(true);
    setResponse(null);

    try {
      const resp = await api.post<ChatApiResponse>("/deck/chat", {
        messages: [{ role: "user", content: text.trim() }],
        commander_oracle_id: null,
        current_constraints: null,
        current_card_names: null,
      });

      setResponse(resp.message);

      if (resp.deck?.commander?.name) {
        setTimeout(() => {
          router.push(
            `/deck/${encodeURIComponent(resp.deck!.commander.name)}`,
          );
        }, 1500);
      }
    } catch {
      setResponse(
        "I couldn't process that request. Try picking a commander above instead!",
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full space-y-3">
      <div className="flex items-end gap-2">
        <div className="relative flex-1">
          <Wand2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-rune/80" />
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(input);
              }
            }}
            placeholder='"Build me an aggressive Krenko deck under $100"'
            className={cn(
              "min-h-[48px] w-full resize-none rounded-xl border border-border bg-card/60",
              "py-3 pl-10 pr-3 text-sm outline-none backdrop-blur-sm",
              "placeholder:italic placeholder:text-muted-foreground/60",
              "focus:border-primary/50 focus:ring-2 focus:ring-primary/25",
            )}
            rows={1}
            disabled={isLoading}
            aria-label="Describe your deck"
          />
        </div>
        <Button
          size="icon"
          className="h-12 w-12 shrink-0 rounded-xl glow-arcane"
          onClick={() => handleSubmit(input)}
          disabled={!input.trim() || isLoading}
          aria-label="Send"
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
        </Button>
      </div>

      {!response && (
        <div className="flex flex-wrap justify-center gap-2">
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              onClick={() => {
                setInput(prompt);
                handleSubmit(prompt);
              }}
              disabled={isLoading}
              className={cn(
                "cursor-pointer rounded-full border border-border bg-card/40 px-3 py-1.5 text-xs",
                "text-muted-foreground transition-all duration-200 backdrop-blur-sm",
                "hover:border-rune/50 hover:bg-rune/5 hover:text-rune",
                "disabled:opacity-50",
              )}
            >
              {prompt}
            </button>
          ))}
        </div>
      )}

      {response && (
        <div className="rounded-xl border border-rune/30 bg-card/60 px-4 py-3 text-sm leading-relaxed text-foreground backdrop-blur-sm">
          {response}
        </div>
      )}
    </div>
  );
}
