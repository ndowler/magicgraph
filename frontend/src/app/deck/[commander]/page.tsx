import { DeckView } from "@/components/deck-view";

interface DeckPageProps {
  params: Promise<{ commander: string }>;
}

export default async function DeckPage({ params }: DeckPageProps) {
  const { commander } = await params;
  const commanderName = decodeURIComponent(commander);

  return <DeckView commanderName={commanderName} />;
}
