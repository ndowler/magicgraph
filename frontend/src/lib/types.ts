export interface Commander {
  oracle_id: string;
  name: string;
  color_identity: string[];
  image_url: string;
  type_line: string;
  cmc: number;
}

export interface DeckCard {
  oracle_id: string;
  name: string;
  slot_category: string;
  score: number;
  explanation: string;
  image_url: string;
  cmc: number;
  type_line: string;
}

export interface DeckConstraints {
  budget?: number;
  power_bracket?: number;
  theme_weights?: Record<string, number>;
  pinned_cards?: string[];
  banned_cards?: string[];
}

export interface Deck {
  id?: number;
  commander: Commander;
  cards: DeckCard[];
  constraints: DeckConstraints;
  name?: string;
  detected_themes?: string[];
}

export interface ComboCardInfo {
  oracle_id: string;
  name: string;
}

export interface ActiveCombo {
  combo_id: string;
  name: string | null;
  description: string | null;
  result_text: string | null;
  cards: ComboCardInfo[];
}

export interface OneAwayCombo {
  combo_id: string;
  name: string | null;
  description: string | null;
  result_text: string | null;
  cards_in_deck: ComboCardInfo[];
  missing_card: ComboCardInfo | null;
}

export interface ComboRadarData {
  active_combos: ActiveCombo[];
  one_away_combos: OneAwayCombo[];
}

export interface SuggestedFix {
  oracle_id: string;
  name: string;
  reason: string;
}

export interface Diagnosis {
  category: string;
  severity: "info" | "warning" | "critical";
  message: string;
  suggested_fix?: SuggestedFix | null;
}

export interface ManaCurveEntry {
  cmc: number;
  count: number;
}

export interface CategoryCount {
  category: string;
  count: number;
  target: number;
}

export interface DoctorResponse {
  diagnostics: Diagnosis[];
  mana_curve: ManaCurveEntry[];
  category_counts: CategoryCount[];
}

export interface SynergyNode {
  id: string;
  name: string;
  group: string;
  image_url: string | null;
  cmc: number | null;
  is_commander: boolean;
}

export interface SynergyEdge {
  source: string;
  target: string;
  weight: number;
  types: string[];
}

export interface SynergyMapData {
  nodes: SynergyNode[];
  edges: SynergyEdge[];
}

export interface ExportResponse {
  content: string;
  filename: string;
  format: string;
}

export type ExportFormat = "text" | "moxfield" | "archidekt";

/** Wire format of a saved deck as returned by the API (color_identity is a
 * string like "BRG", card fields may be null). */
export interface SavedDeck {
  id: number;
  name: string;
  commander: {
    oracle_id: string;
    name: string;
    color_identity: string;
    type_line?: string | null;
    image_url?: string | null;
    cmc?: number | null;
  };
  cards: {
    oracle_id: string;
    name: string;
    score: number;
    slot_category: string;
    explanation: string;
    type_line?: string | null;
    cmc?: number | null;
    image_url?: string | null;
    color_identity?: string | null;
  }[];
  constraints: DeckConstraints | null;
  created_at: string;
  updated_at: string;
}

export interface DeckSummary {
  id: number;
  name: string;
  commander_name: string;
  commander_oracle_id: string;
  commander_image_url?: string | null;
  card_count: number;
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ChatApiResponse {
  message: string;
  action_type: string | null;
  deck: {
    commander: {
      oracle_id: string;
      name: string;
      color_identity: string;
      type_line?: string;
      image_url?: string;
      cmc?: number;
    };
    cards: {
      oracle_id: string;
      name: string;
      score: number;
      slot_category: string;
      explanation: string;
      type_line?: string;
      cmc?: number;
      image_url?: string;
      color_identity?: string;
    }[];
    total_cards: number;
    constraints?: DeckConstraints;
  } | null;
  pinned: string[] | null;
  banned: string[] | null;
}

export interface ScoreComponent {
  factor: string;
  raw_value: number;
  weight: number;
  weighted_value: number;
  label: string;
}

export interface ComboInfo {
  combo_id: string;
  name: string | null;
  result_text: string | null;
  cards: string[];
}

export interface SwapSuggestion {
  oracle_id: string;
  name: string;
  score: number;
  slot_category: string;
  explanation: string;
  type_line?: string | null;
  cmc?: number | null;
  image_url?: string | null;
  color_identity?: string | null;
}

export interface SwapResponse {
  suggestions: SwapSuggestion[];
}

export interface ExplainData {
  oracle_id: string;
  name: string;
  score: number;
  breakdown: {
    edhrec_synergy: number;
    edhrec_inclusion: number;
    shared_themes: number;
    combo_count: number;
  };
  explanation: string;
  reason_path: string[];
  score_components: ScoreComponent[];
  shared_theme_names: string[];
  combos: ComboInfo[];
  slot_category: string;
  commander_name: string;
  image_url: string | null;
}
