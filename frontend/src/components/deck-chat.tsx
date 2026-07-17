"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import type { DeckConstraints, Deck, ChatApiResponse } from "@/lib/types";
import {
  MessageCircle,
  Send,
  X,
  Sparkles,
  Loader2,
  Wand2,
} from "lucide-react";

interface UiChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  actionType?: string;
  deckUpdated?: boolean;
}

interface DeckChatProps {
  commanderOracleId?: string;
  commanderName?: string;
  constraints?: DeckConstraints;
  currentCardNames?: string[];
  onDeckUpdate?: (deck: Deck) => void;
  onConstraintsUpdate?: (constraints: DeckConstraints) => void;
}

const SUGGESTIONS = [
  "Build me an aggressive token deck",
  "Lower the budget to $75",
  "Add more card draw",
  "What combos are in my deck?",
  "Remove all cards over 5 mana",
  "Make it more competitive",
];

function generateId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function DeckChat({
  commanderOracleId,
  commanderName,
  constraints,
  currentCardNames,
  onDeckUpdate,
  onConstraintsUpdate,
}: DeckChatProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<UiChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  const sendMessage = useCallback(
    async (text: string) => {
      if (!text.trim() || isLoading) return;

      const userMsg: UiChatMessage = {
        id: generateId(),
        role: "user",
        content: text.trim(),
        timestamp: new Date(),
      };

      setMessages((prev) => [...prev, userMsg]);
      setInput("");
      setIsLoading(true);
      setShowSuggestions(false);

      try {
        const apiMessages = [...messages, userMsg].map((m) => ({
          role: m.role,
          content: m.content,
        }));

        const response = await api.post<ChatApiResponse>("/deck/chat", {
          messages: apiMessages,
          commander_oracle_id: commanderOracleId || null,
          current_constraints: constraints || null,
          current_card_names: currentCardNames || null,
        });

        const assistantMsg: UiChatMessage = {
          id: generateId(),
          role: "assistant",
          content: response.message,
          timestamp: new Date(),
          actionType: response.action_type || undefined,
          deckUpdated: !!response.deck,
        };

        setMessages((prev) => [...prev, assistantMsg]);

        if (response.deck && onDeckUpdate) {
          const deck: Deck = {
            commander: {
              oracle_id: response.deck.commander.oracle_id,
              name: response.deck.commander.name,
              color_identity: response.deck.commander.color_identity
                ? response.deck.commander.color_identity.split("")
                : [],
              image_url: response.deck.commander.image_url || "",
              type_line: response.deck.commander.type_line || "",
              cmc: response.deck.commander.cmc || 0,
            },
            cards: response.deck.cards.map((c) => ({
              oracle_id: c.oracle_id,
              name: c.name,
              score: c.score,
              slot_category: c.slot_category,
              explanation: c.explanation,
              image_url: c.image_url || "",
              cmc: c.cmc || 0,
              type_line: c.type_line || "",
            })),
            constraints: response.deck.constraints || {},
          };
          onDeckUpdate(deck);

          if (response.deck.constraints && onConstraintsUpdate) {
            onConstraintsUpdate(response.deck.constraints);
          }
        }
      } catch (err) {
        const errorMsg: UiChatMessage = {
          id: generateId(),
          role: "assistant",
          content:
            err instanceof Error
              ? `Sorry, something went wrong: ${err.message}`
              : "Sorry, I encountered an unexpected error. Please try again.",
          timestamp: new Date(),
          actionType: "error",
        };
        setMessages((prev) => [...prev, errorMsg]);
      } finally {
        setIsLoading(false);
      }
    },
    [
      isLoading,
      messages,
      commanderOracleId,
      constraints,
      currentCardNames,
      onDeckUpdate,
      onConstraintsUpdate,
    ],
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  const actionBadge = (type?: string) => {
    if (!type || type === "info") return null;
    const labels: Record<string, { text: string; variant: "default" | "secondary" | "outline" | "destructive" }> = {
      build: { text: "Built deck", variant: "default" },
      tune: { text: "Tuned deck", variant: "secondary" },
      pin: { text: "Pinned cards", variant: "outline" },
      ban: { text: "Banned cards", variant: "destructive" },
      error: { text: "Error", variant: "destructive" },
    };
    const info = labels[type];
    if (!info) return null;
    return (
      <Badge variant={info.variant} className="mt-1 text-[10px]">
        <Sparkles className="mr-1 h-2.5 w-2.5" />
        {info.text}
      </Badge>
    );
  };

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className={cn(
          "fixed bottom-6 right-6 z-50 flex h-14 w-14 cursor-pointer items-center justify-center",
          "rounded-full bg-primary text-primary-foreground glow-arcane",
          "transition-all duration-200 hover:scale-105",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        )}
        aria-label="Open deck chat"
      >
        <MessageCircle className="h-6 w-6" />
      </button>
    );
  }

  return (
    <div
      className={cn(
        "fixed bottom-6 right-6 z-50 flex flex-col",
        "h-[min(600px,calc(100vh-3rem))] w-[min(420px,calc(100vw-3rem))]",
        "rounded-2xl border border-border bg-popover/95 shadow-2xl backdrop-blur-md",
        "animate-in slide-in-from-bottom-4 fade-in duration-200",
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 ring-1 ring-primary/30">
            <Wand2 className="h-4 w-4 text-primary" />
          </div>
          <div>
            <h3 className="font-display text-base font-semibold leading-none">Talk to Your Deck</h3>
            {commanderName && (
              <p className="mt-0.5 text-[11px] italic text-muted-foreground">
                Building with {commanderName}
              </p>
            )}
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={() => setIsOpen(false)}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-hidden" ref={scrollContainerRef}>
        <ScrollArea className="h-full">
          <div className="flex flex-col gap-3 px-4 py-4">
            {messages.length === 0 && (
              <div className="flex flex-col items-center gap-3 py-8 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
                  <Sparkles className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-medium">
                    Tell me what you want to build
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Describe your ideal deck in plain English and I&apos;ll
                    handle the rest.
                  </p>
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div
                key={msg.id}
                className={cn(
                  "flex flex-col gap-0.5",
                  msg.role === "user" ? "items-end" : "items-start",
                )}
              >
                <div
                  className={cn(
                    "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed",
                    msg.role === "user"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted",
                    msg.actionType === "error" &&
                      msg.role === "assistant" &&
                      "border border-destructive/30 bg-destructive/10",
                  )}
                >
                  {msg.content}
                </div>
                {msg.role === "assistant" && actionBadge(msg.actionType)}
              </div>
            ))}

            {isLoading && (
              <div className="flex items-start gap-0.5">
                <div className="flex items-center gap-2 rounded-2xl bg-muted px-3.5 py-2.5 text-sm">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                  <span className="text-muted-foreground">Thinking...</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </ScrollArea>
      </div>

      {/* Suggestions */}
      {showSuggestions && messages.length === 0 && (
        <div className="border-t px-3 py-2">
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTIONS.slice(0, 4).map((s) => (
              <button
                key={s}
                onClick={() => sendMessage(s)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11px]",
                  "text-muted-foreground transition-colors",
                  "hover:border-primary/40 hover:text-foreground",
                )}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Input */}
      <div className="border-t p-3">
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              commanderName
                ? `Ask about your ${commanderName} deck...`
                : "Describe the deck you want to build..."
            }
            className={cn(
              "max-h-24 min-h-[40px] flex-1 resize-none rounded-xl border bg-muted/50",
              "px-3 py-2.5 text-sm outline-none",
              "placeholder:text-muted-foreground/60",
              "focus:border-primary/40 focus:ring-1 focus:ring-primary/20",
            )}
            rows={1}
            disabled={isLoading}
          />
          <Button
            size="icon"
            className="h-10 w-10 shrink-0 rounded-xl"
            onClick={() => sendMessage(input)}
            disabled={!input.trim() || isLoading}
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
