import type { Metadata } from "next";
import Link from "next/link";
import { Inter, Playfair_Display, JetBrains_Mono } from "next/font/google";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Tutor — MTG Commander Deck Builder",
  description:
    "Build, tune, and understand Commander decks with graph-powered synergy analysis.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${playfair.variable} ${jetbrainsMono.variable} h-full antialiased dark`}
    >
      <body className="min-h-full flex flex-col">
        <TooltipProvider>
          <header className="sticky top-0 z-40 flex items-center justify-between border-b border-border/50 bg-background/70 px-6 py-3 backdrop-blur-md">
            <Link
              href="/"
              className="font-display text-lg font-semibold tracking-tight"
            >
              Tutor
            </Link>
            <nav>
              <Link
                href="/my-decks"
                className="text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                My Decks
              </Link>
            </nav>
          </header>
          {children}
          <footer className="mt-auto border-t border-border/40 px-6 py-5 text-center text-xs leading-relaxed text-muted-foreground/60">
            Card data and imagery by Scryfall · Synergy data by EDHREC · Combos by
            Commander Spellbook. Tutor is unofficial Fan Content and is not
            affiliated with Wizards of the Coast.
          </footer>
        </TooltipProvider>
      </body>
    </html>
  );
}
