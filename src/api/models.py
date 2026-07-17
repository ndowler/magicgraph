"""Pydantic request / response models for the Tutor API."""

from __future__ import annotations

from pydantic import BaseModel, Field


# -- Auth --------------------------------------------------------------------

class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=3)
    password: str = Field(..., min_length=8)


class LoginRequest(BaseModel):
    email: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserResponse(BaseModel):
    id: int
    email: str
    created_at: str


# -- Commanders --------------------------------------------------------------

class CommanderResult(BaseModel):
    oracle_id: str
    name: str
    color_identity: str
    type_line: str | None = None
    image_url: str | None = None
    cmc: float | None = None


# -- Deck Build / Tune ------------------------------------------------------

class DeckConstraints(BaseModel):
    budget: float | None = None
    power_bracket: int | None = Field(None, ge=1, le=5)
    theme_weights: dict[str, float] = Field(default_factory=dict)
    pinned_cards: list[str] = Field(default_factory=list)
    banned_cards: list[str] = Field(default_factory=list)


class BuildRequest(BaseModel):
    commander_oracle_id: str
    constraints: DeckConstraints = Field(default_factory=DeckConstraints)


class TuneRequest(BaseModel):
    commander_oracle_id: str
    constraints: DeckConstraints


class DeckCardResponse(BaseModel):
    oracle_id: str
    name: str
    score: float = 0.0
    slot_category: str = ""
    explanation: str = ""
    type_line: str | None = None
    cmc: float | None = None
    image_url: str | None = None
    color_identity: str | None = None


class DeckResponse(BaseModel):
    commander: CommanderResult
    cards: list[DeckCardResponse]
    total_cards: int
    constraints: DeckConstraints | None = None
    detected_themes: list[str] = Field(default_factory=list)


# -- Swap ---------------------------------------------------------------------

class SwapRequest(BaseModel):
    commander_oracle_id: str
    card_oracle_id: str
    deck_oracle_ids: list[str] = Field(default_factory=list)
    limit: int = Field(5, ge=1, le=20)


class SwapResponse(BaseModel):
    suggestions: list[DeckCardResponse]


# -- Suggest (individual card recommendations) -------------------------------

class SuggestRequest(BaseModel):
    commander_oracle_id: str
    deck_oracle_ids: list[str] = Field(default_factory=list)
    category: str | None = None
    limit: int = Field(20, ge=1, le=50)


# -- Explain -----------------------------------------------------------------

class ScoreComponent(BaseModel):
    factor: str
    raw_value: float
    weight: float
    weighted_value: float
    label: str


class ComboInfo(BaseModel):
    combo_id: str
    name: str | None = None
    result_text: str | None = None
    cards: list[str] = Field(default_factory=list)


class ExplainResponse(BaseModel):
    oracle_id: str
    name: str
    score: float
    breakdown: dict
    explanation: str
    reason_path: list[str] = Field(default_factory=list)
    score_components: list[ScoreComponent] = Field(default_factory=list)
    shared_theme_names: list[str] = Field(default_factory=list)
    combos: list[ComboInfo] = Field(default_factory=list)
    slot_category: str = ""
    commander_name: str = ""
    image_url: str | None = None


# -- Deck CRUD ---------------------------------------------------------------

class SaveDeckRequest(BaseModel):
    name: str
    commander_oracle_id: str
    cards: list[DeckCardResponse]
    constraints: DeckConstraints | None = None


class DeckSummary(BaseModel):
    id: int
    name: str
    commander_name: str
    commander_oracle_id: str
    commander_image_url: str | None = None
    card_count: int = 0
    created_at: str
    updated_at: str


class SavedDeckResponse(BaseModel):
    id: int
    name: str
    commander: CommanderResult
    cards: list[DeckCardResponse]
    constraints: dict | None = None
    created_at: str
    updated_at: str


# -- Combos ------------------------------------------------------------------

class ComboCardInfo(BaseModel):
    oracle_id: str
    name: str


class ComboResult(BaseModel):
    combo_id: str
    name: str | None = None
    description: str | None = None
    result_text: str | None = None
    cards: list[ComboCardInfo]


class OneAwayCombo(BaseModel):
    combo_id: str
    name: str | None = None
    description: str | None = None
    result_text: str | None = None
    cards_in_deck: list[ComboCardInfo]
    missing_card: ComboCardInfo | None = None


class ComboRadarRequest(BaseModel):
    deck_oracle_ids: list[str]


class ComboRadarResponse(BaseModel):
    active_combos: list[ComboResult]
    one_away_combos: list[OneAwayCombo]


# -- Doctor ------------------------------------------------------------------

class SuggestedFix(BaseModel):
    oracle_id: str
    name: str
    reason: str


class DiagnosticItem(BaseModel):
    category: str
    message: str
    severity: str
    suggested_fix: SuggestedFix | None = None


class ManaCurveEntry(BaseModel):
    cmc: int
    count: int


class CategoryCount(BaseModel):
    category: str
    count: int
    target: int


class DoctorRequest(BaseModel):
    commander_oracle_id: str
    deck_oracle_ids: list[str]
    slot_categories: dict[str, str] | None = None


class DoctorResponse(BaseModel):
    diagnostics: list[DiagnosticItem]
    mana_curve: list[ManaCurveEntry]
    category_counts: list[CategoryCount]


# -- Synergy Map -------------------------------------------------------------

class SynergyMapRequest(BaseModel):
    commander_oracle_id: str
    deck_oracle_ids: list[str]
    slot_categories: dict[str, str] | None = None


class SynergyNode(BaseModel):
    id: str
    name: str
    group: str
    image_url: str | None = None
    cmc: float | None = None
    is_commander: bool = False


class SynergyEdge(BaseModel):
    source: str
    target: str
    weight: float
    types: list[str] = Field(default_factory=list)


class SynergyMapResponse(BaseModel):
    nodes: list[SynergyNode]
    edges: list[SynergyEdge]


# -- Export ------------------------------------------------------------------

class ExportRequest(BaseModel):
    commander_name: str
    cards: list[DeckCardResponse]
    format: str = Field(default="text", pattern=r"^(text|moxfield|archidekt)$")


class ExportResponse(BaseModel):
    content: str
    filename: str
    format: str


# -- Chat / NL Building -----------------------------------------------------

class ChatMessage(BaseModel):
    role: str = Field(..., pattern=r"^(user|assistant)$")
    content: str


class ChatRequest(BaseModel):
    messages: list[ChatMessage]
    commander_oracle_id: str | None = None
    current_constraints: DeckConstraints | None = None
    current_card_names: list[str] | None = None


class ChatResponse(BaseModel):
    message: str
    action_type: str | None = None
    deck: DeckResponse | None = None
    pinned: list[str] | None = None
    banned: list[str] | None = None
