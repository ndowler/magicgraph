import type {
  ComboRadarData,
  DeckSummary,
  ExplainData,
  ExportFormat,
  ExportResponse,
  SavedDeck,
  SwapResponse,
  SynergyMapData,
} from "@/lib/types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(
  path: string,
  opts: RequestInit = {},
): Promise<T> {
  const token =
    typeof window !== "undefined" ? localStorage.getItem("tutor_token") : null;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(opts.headers as Record<string, string>),
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...opts, headers });

  if (!res.ok) {
    const body = await res.text();
    throw new ApiError(res.status, body);
  }

  return res.json() as Promise<T>;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "POST", body: JSON.stringify(body) }),
  put: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "PUT", body: JSON.stringify(body) }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
};

export function explainCard(
  cardOracleId: string,
  commanderOracleId: string,
) {
  return api.get<ExplainData>(
    `/deck/explain/${encodeURIComponent(cardOracleId)}?commander_oracle_id=${encodeURIComponent(commanderOracleId)}`,
  );
}

export async function fetchCombos(
  deckOracleIds: string[],
): Promise<ComboRadarData> {
  return api.post<ComboRadarData>("/deck/combos", {
    deck_oracle_ids: deckOracleIds,
  });
}

export async function fetchSynergyMap(
  commanderOracleId: string,
  deckOracleIds: string[],
  slotCategories?: Record<string, string>,
): Promise<SynergyMapData> {
  return api.post<SynergyMapData>("/deck/synergy-map", {
    commander_oracle_id: commanderOracleId,
    deck_oracle_ids: deckOracleIds,
    slot_categories: slotCategories ?? null,
  });
}

export async function exportDeck(
  commanderName: string,
  cards: { name: string; slot_category?: string }[],
  format: ExportFormat,
): Promise<ExportResponse> {
  return api.post<ExportResponse>("/deck/export", {
    commander_name: commanderName,
    cards,
    format,
  });
}

export async function fetchSuggestions(
  commanderOracleId: string,
  deckOracleIds: string[],
  category?: string | null,
  limit = 20,
): Promise<SwapResponse> {
  return api.post<SwapResponse>("/deck/suggest", {
    commander_oracle_id: commanderOracleId,
    deck_oracle_ids: deckOracleIds,
    category: category ?? null,
    limit,
  });
}

export async function fetchSwapSuggestions(
  commanderOracleId: string,
  cardOracleId: string,
  deckOracleIds: string[],
): Promise<SwapResponse> {
  return api.post<SwapResponse>("/deck/swap", {
    commander_oracle_id: commanderOracleId,
    card_oracle_id: cardOracleId,
    deck_oracle_ids: deckOracleIds,
  });
}

export async function getDeck(deckId: number): Promise<SavedDeck> {
  return api.get<SavedDeck>(`/decks/${deckId}`);
}

export async function saveDeck(
  name: string,
  commanderOracleId: string,
  cards: {
    oracle_id: string;
    name: string;
    score?: number;
    slot_category?: string;
    explanation?: string;
  }[],
  constraints?: Record<string, unknown> | null,
): Promise<SavedDeck> {
  return api.post<SavedDeck>("/deck/save", {
    name,
    commander_oracle_id: commanderOracleId,
    cards,
    constraints: constraints ?? null,
  });
}

export async function listDecks(): Promise<DeckSummary[]> {
  return api.get<DeckSummary[]>("/decks");
}

export async function deleteDeck(deckId: number): Promise<void> {
  await api.delete(`/decks/${deckId}`);
}
