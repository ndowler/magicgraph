"""
Scoring engine for card candidates.

score(card) = w1 * edhrec_synergy
            + w2 * edhrec_inclusion_rate
            + w3 * shared_theme_strength
            + w4 * combo_membership
            + w5 * role_fit
            - w6 * price_penalty      (not implemented in MVP)
            - w7 * power_mismatch     (not implemented in MVP)
"""

from __future__ import annotations

from dataclasses import dataclass

DEFAULT_WEIGHTS: dict[str, float] = {
    "edhrec_synergy": 3.0,
    "edhrec_inclusion": 2.0,
    "shared_theme": 1.5,
    "combo_membership": 2.0,
}


@dataclass(slots=True)
class ScoredCard:
    oracle_id: str
    name: str
    score: float
    slot_category: str
    explanation: str
    edhrec_synergy: float
    edhrec_inclusion: float
    shared_themes: int
    combo_count: int


def score_card(
    oracle_id: str,
    name: str,
    edhrec_synergy: float = 0.0,
    edhrec_inclusion: float = 0.0,
    shared_theme_count: int = 0,
    combo_count: int = 0,
    category: str = "",
    weights: dict[str, float] | None = None,
) -> ScoredCard:
    """Score a single card candidate and return a ScoredCard with explanation."""
    w = weights or DEFAULT_WEIGHTS

    theme_strength = min(shared_theme_count / 5.0, 1.0)
    combo_signal = min(combo_count / 3.0, 1.0)

    raw_score = (
        w.get("edhrec_synergy", 3.0) * edhrec_synergy
        + w.get("edhrec_inclusion", 2.0) * edhrec_inclusion
        + w.get("shared_theme", 1.5) * theme_strength
        + w.get("combo_membership", 2.0) * combo_signal
    )

    parts: list[str] = []
    if edhrec_synergy > 0:
        parts.append(f"EDHREC synergy {edhrec_synergy:+.2f}")
    if edhrec_inclusion > 0:
        parts.append(f"{edhrec_inclusion:.0%} inclusion rate")
    if shared_theme_count > 0:
        parts.append(f"shares {shared_theme_count} theme(s)")
    if combo_count > 0:
        parts.append(f"in {combo_count} combo(s)")

    explanation = "; ".join(parts) if parts else "baseline candidate"

    return ScoredCard(
        oracle_id=oracle_id,
        name=name,
        score=round(raw_score, 4),
        slot_category=category or "Other",
        explanation=explanation,
        edhrec_synergy=edhrec_synergy,
        edhrec_inclusion=edhrec_inclusion,
        shared_themes=shared_theme_count,
        combo_count=combo_count,
    )
