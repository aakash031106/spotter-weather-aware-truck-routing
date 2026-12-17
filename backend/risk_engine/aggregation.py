"""Route-level risk aggregation and segment mileage attribution."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Sequence

from .classifier import RISK_SCORE_MAP, RiskLevel


@dataclass(frozen=True)
class RouteRiskSummary:
    total_distance_miles: float
    severe_miles: float
    high_risk_miles: float
    moderate_risk_miles: float
    low_risk_miles: float
    no_travel_miles: float
    unknown_miles: float
    no_travel_segments: int
    severe_checkpoints: int
    high_checkpoints: int
    moderate_checkpoints: int
    low_checkpoints: int
    unknown_checkpoints: int
    affected_checkpoints: int
    average_risk_score: float | None
    assessed_coverage_pct: float
    is_safe: bool
    has_incomplete_forecast: bool
    safety_status: str


def compute_checkpoint_spans(distances_miles: Sequence[float], total_distance_miles: float) -> list[float]:
    """
    Partition [0, total_distance_miles] across checkpoints using Voronoi midpoints.
    Every checkpoint represents the corridor from the midpoint with its predecessor
    to the midpoint with its successor. The sum of all spans equals total_distance_miles.
    """
    n = len(distances_miles)
    if n == 0:
        return []
    if n == 1:
        return [max(0.0, total_distance_miles)]

    spans: list[float] = []
    for i in range(n):
        start = 0.0 if i == 0 else (distances_miles[i - 1] + distances_miles[i]) / 2.0
        end = (
            total_distance_miles
            if i == n - 1
            else (distances_miles[i] + distances_miles[i + 1]) / 2.0
        )
        spans.append(max(0.0, end - start))
    return spans


def aggregate_route_risk(
    checkpoints: Sequence[dict],
    total_distance_miles: float,
) -> RouteRiskSummary:
    """
    Aggregate checkpoint risk classifications into route-level mileage metrics,
    segment counts, average risk score (distance-weighted over assessed spans),
    and overall route safety flags.
    """
    if not checkpoints:
        return RouteRiskSummary(
            total_distance_miles=round(total_distance_miles, 2),
            severe_miles=0.0,
            high_risk_miles=0.0,
            moderate_risk_miles=0.0,
            low_risk_miles=0.0,
            no_travel_miles=0.0,
            unknown_miles=round(total_distance_miles, 2),
            no_travel_segments=0,
            severe_checkpoints=0,
            high_checkpoints=0,
            moderate_checkpoints=0,
            low_checkpoints=0,
            unknown_checkpoints=0,
            affected_checkpoints=0,
            average_risk_score=None,
            assessed_coverage_pct=0.0,
            is_safe=True,
            has_incomplete_forecast=True,
            safety_status="INCOMPLETE_FORECAST",
        )

    distances = [float(cp["distance_miles"]) for cp in checkpoints]
    spans = compute_checkpoint_spans(distances, float(total_distance_miles))

    miles_by_risk: dict[RiskLevel, float] = {level: 0.0 for level in RiskLevel}
    counts_by_risk: dict[RiskLevel, int] = {level: 0 for level in RiskLevel}
    weighted_score_sum = 0.0
    assessed_miles = 0.0

    for cp, span in zip(checkpoints, spans):
        risk = RiskLevel(cp["risk_level"])
        miles_by_risk[risk] += span
        counts_by_risk[risk] += 1
        score = RISK_SCORE_MAP.get(risk)
        if score is not None:
            weighted_score_sum += score * span
            assessed_miles += span

    avg_score = round(weighted_score_sum / assessed_miles, 3) if assessed_miles > 0 else None
    coverage_pct = (
        round((assessed_miles / total_distance_miles) * 100.0, 1)
        if total_distance_miles > 0
        else (100.0 if assessed_miles > 0 or counts_by_risk[RiskLevel.UNKNOWN] == 0 else 0.0)
    )

    no_travel_count = counts_by_risk[RiskLevel.NO_TRAVEL]
    severe_count = counts_by_risk[RiskLevel.SEVERE]
    high_count = counts_by_risk[RiskLevel.HIGH]
    moderate_count = counts_by_risk[RiskLevel.MODERATE]
    low_count = counts_by_risk[RiskLevel.LOW]
    unknown_count = counts_by_risk[RiskLevel.UNKNOWN]

    affected_count = no_travel_count + severe_count + high_count + moderate_count + unknown_count
    is_safe = no_travel_count == 0
    has_incomplete = unknown_count > 0

    if not is_safe:
        safety_status = "NO_TRAVEL"
    elif severe_count > 0 or high_count > 0:
        safety_status = "CAUTION"
    elif has_incomplete:
        safety_status = "INCOMPLETE_FORECAST"
    elif moderate_count > 0:
        safety_status = "MODERATE"
    else:
        safety_status = "SAFE"

    return RouteRiskSummary(
        total_distance_miles=round(total_distance_miles, 2),
        severe_miles=round(miles_by_risk[RiskLevel.SEVERE], 2),
        high_risk_miles=round(miles_by_risk[RiskLevel.HIGH], 2),
        moderate_risk_miles=round(miles_by_risk[RiskLevel.MODERATE], 2),
        low_risk_miles=round(miles_by_risk[RiskLevel.LOW], 2),
        no_travel_miles=round(miles_by_risk[RiskLevel.NO_TRAVEL], 2),
        unknown_miles=round(miles_by_risk[RiskLevel.UNKNOWN], 2),
        no_travel_segments=no_travel_count,
        severe_checkpoints=severe_count,
        high_checkpoints=high_count,
        moderate_checkpoints=moderate_count,
        low_checkpoints=low_count,
        unknown_checkpoints=unknown_count,
        affected_checkpoints=affected_count,
        average_risk_score=avg_score,
        assessed_coverage_pct=coverage_pct,
        is_safe=is_safe,
        has_incomplete_forecast=has_incomplete,
        safety_status=safety_status,
    )
