import { DeckView } from "@/components/deck-view";

interface SavedDeckPageProps {
  params: Promise<{ id: string }>;
}

export default async function SavedDeckPage({ params }: SavedDeckPageProps) {
  const { id } = await params;
  const deckId = Number.parseInt(id, 10);

  return <DeckView deckId={Number.isNaN(deckId) ? undefined : deckId} />;
}
