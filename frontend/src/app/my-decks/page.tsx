import { MyDecks } from "@/components/my-decks";

export default function MyDecksPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-12">
      <div className="mb-2 chapter-title">Chapter II · Library</div>
      <h1 className="font-display mb-8 text-4xl font-semibold tracking-tight">My Decks</h1>
      <MyDecks />
    </div>
  );
}
