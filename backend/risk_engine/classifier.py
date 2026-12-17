"""Risk classification engine for weather and truck load thresholds."""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum


class RiskLevel(str, Enum):
    LOW = "LOW"
    MODERATE = "MODERATE"
    HIGH = "HIGH"
    SEVERE = "SEVERE"
    NO_TRAVEL = "NO_TRAVEL"
    UNKNOWN = "UNKNOWN"


RISK_SCORE_MAP: dict[RiskLevel, float] = {
    RiskLevel.LOW: 1.0,
    RiskLevel.MODERATE: 2.0,
    RiskLevel.HIGH: 3.0,
    RiskLevel.SEVERE: 4.0,
    RiskLevel.NO_TRAVEL: 5.0,
}

RISK_ORDER: dict[RiskLevel, int] = {
    RiskLevel.LOW: 1,
    RiskLevel.MODERATE: 2,
    RiskLevel.HIGH: 3,
    RiskLevel.SEVERE: 4,
    RiskLevel.NO_TRAVEL: 5,
    RiskLevel.UNKNOWN: 0,
}

RISK_DISPLAY_LABEL: dict[RiskLevel, str] = {
    RiskLevel.LOW: "Low",
    RiskLevel.MODERATE: "Moderate",
    RiskLevel.HIGH: "High",
    RiskLevel.SEVERE: "Severe",
    RiskLevel.NO_TRAVEL: "No Travel",
    RiskLevel.UNKNOWN: "Unknown",
}


@dataclass(frozen=True)
class CheckpointRiskResult:
    overall_risk: RiskLevel
    wind_risk: RiskLevel
    effective_wind_risk: RiskLevel
    rain_risk: RiskLevel
    snow_risk: RiskLevel
    load_override_applied: bool
    load_override_reason: str | None
    has_missing_data: bool
    explanation: str
    reasons: list[str] = field(default_factory=list)
    risk_score: float | None = None


def classify_wind(wind_mph: float | None) -> RiskLevel:
    """Classify wind speed (mph) according to Spotter AI thresholds."""
    if wind_mph is None:
        return RiskLevel.UNKNOWN
    if wind_mph < 25.0:
        return RiskLevel.LOW
    if wind_mph < 35.0:
        return RiskLevel.MODERATE
    if wind_mph < 45.0:
        return RiskLevel.HIGH
    if wind_mph < 55.0:
        return RiskLevel.SEVERE
    return RiskLevel.NO_TRAVEL


def classify_rain(rain_in_hr: float | None) -> RiskLevel:
    """Classify rainfall rate (in/hr) according to Spotter AI thresholds."""
    if rain_in_hr is None:
        return RiskLevel.UNKNOWN
    if rain_in_hr < 0.10:
        return RiskLevel.LOW
    if rain_in_hr < 0.25:
        return RiskLevel.MODERATE
    if rain_in_hr < 0.50:
        return RiskLevel.HIGH
    if rain_in_hr <= 1.00:
        return RiskLevel.SEVERE
    return RiskLevel.NO_TRAVEL


def classify_snow(snow_in_hr: float | None) -> RiskLevel:
    """Classify snowfall rate (in/hr) according to Spotter AI thresholds."""
    if snow_in_hr is None:
        return RiskLevel.UNKNOWN
    if snow_in_hr < 0.5:
        return RiskLevel.LOW
    if snow_in_hr < 1.0:
        return RiskLevel.MODERATE
    if snow_in_hr < 2.0:
        return RiskLevel.HIGH
    if snow_in_hr <= 3.0:
        return RiskLevel.SEVERE
    return RiskLevel.NO_TRAVEL


def apply_load_rules(
    wind_mph: float | None,
    base_wind_risk: RiskLevel,
    load_weight_lb: float,
) -> tuple[RiskLevel, bool, str | None]:
    """
    Apply truck load weight overrides to wind risk:
    1. >= 55 mph -> NO TRAVEL for any load.
    2. 45 to <55 mph + > 30,000 lb -> NO TRAVEL.
    3. 35 to <45 mph + > 40,000 lb -> SEVERE.
    """
    if wind_mph is None:
        return base_wind_risk, False, None

    if wind_mph >= 55.0:
        return (
            RiskLevel.NO_TRAVEL,
            True,
            f"Wind {wind_mph:.1f} mph (>= 55 mph) triggers NO TRAVEL for all load weights.",
        )
    if 45.0 <= wind_mph < 55.0 and load_weight_lb > 30000.0:
        return (
            RiskLevel.NO_TRAVEL,
            True,
            f"Wind {wind_mph:.1f} mph (45–54 mph) with {load_weight_lb:,.0f} lb load (> 30,000 lb) escalates to NO TRAVEL.",
        )
    if 35.0 <= wind_mph < 45.0 and load_weight_lb > 40000.0:
        return (
            RiskLevel.SEVERE,
            True,
            f"Wind {wind_mph:.1f} mph (35–44 mph) with {load_weight_lb:,.0f} lb load (> 40,000 lb) escalates to SEVERE.",
        )
    return base_wind_risk, False, None


def evaluate_checkpoint_risk(
    wind_mph: float | None,
    rain_in_hr: float | None,
    snow_in_hr: float | None,
    load_weight_lb: float,
    forecast_available: bool = True,
) -> CheckpointRiskResult:
    """
    Evaluate all weather and load rules for a single checkpoint.
    - Uses highest applicable risk across wind (with load overrides), rain, snow.
    - Never downgrades NO_TRAVEL.
    - Missing weather data is classified as UNKNOWN, never LOW.
    """
    if not forecast_available or (
        wind_mph is None and rain_in_hr is None and snow_in_hr is None
    ):
        return CheckpointRiskResult(
            overall_risk=RiskLevel.UNKNOWN,
            wind_risk=RiskLevel.UNKNOWN,
            effective_wind_risk=RiskLevel.UNKNOWN,
            rain_risk=RiskLevel.UNKNOWN,
            snow_risk=RiskLevel.UNKNOWN,
            load_override_applied=False,
            load_override_reason=None,
            has_missing_data=True,
            explanation="Weather forecast unavailable for this checkpoint ETA (classified as UNKNOWN).",
            reasons=["Forecast data unavailable for checkpoint ETA."],
            risk_score=None,
        )

    wind_risk = classify_wind(wind_mph)
    effective_wind_risk, load_applied, load_reason = apply_load_rules(
        wind_mph, wind_risk, load_weight_lb
    )
    rain_risk = classify_rain(rain_in_hr)
    snow_risk = classify_snow(snow_in_hr)

    missing_fields: list[str] = []
    if wind_mph is None:
        missing_fields.append("wind")
    if rain_in_hr is None:
        missing_fields.append("rain")
    if snow_in_hr is None:
        missing_fields.append("snow")

    has_missing = len(missing_fields) > 0
    known_components = [
        r
        for r in (effective_wind_risk, rain_risk, snow_risk)
        if r != RiskLevel.UNKNOWN
    ]
    max_known = max(known_components, key=lambda r: RISK_ORDER[r])

    if max_known == RiskLevel.NO_TRAVEL:
        overall = RiskLevel.NO_TRAVEL
    elif has_missing and RISK_ORDER[max_known] < RISK_ORDER[RiskLevel.HIGH]:
        overall = RiskLevel.UNKNOWN
    else:
        overall = max_known

    reasons: list[str] = []
    if wind_mph is not None:
        if load_applied and load_reason:
            reasons.append(load_reason)
        elif effective_wind_risk != RiskLevel.LOW:
            reasons.append(
                f"Wind {wind_mph:.1f} mph classified as {RISK_DISPLAY_LABEL[effective_wind_risk].upper()}."
            )
    if rain_in_hr is not None and rain_risk != RiskLevel.LOW:
        reasons.append(
            f"Rain {rain_in_hr:.2f} in/hr classified as {RISK_DISPLAY_LABEL[rain_risk].upper()}."
        )
    if snow_in_hr is not None and snow_risk != RiskLevel.LOW:
        reasons.append(
            f"Snow {snow_in_hr:.2f} in/hr classified as {RISK_DISPLAY_LABEL[snow_risk].upper()}."
        )
    if missing_fields:
        reasons.append(f"Missing measurement(s): {', '.join(missing_fields)}.")

    if not reasons:
        reasons.append(
            f"All conditions within LOW thresholds (wind {wind_mph:.1f} mph, rain {rain_in_hr:.2f} in/hr, snow {snow_in_hr:.2f} in/hr)."
        )

    return CheckpointRiskResult(
        overall_risk=overall,
        wind_risk=wind_risk,
        effective_wind_risk=effective_wind_risk,
        rain_risk=rain_risk,
        snow_risk=snow_risk,
        load_override_applied=load_applied,
        load_override_reason=load_reason,
        has_missing_data=has_missing,
        explanation=" ".join(reasons),
        reasons=reasons,
        risk_score=RISK_SCORE_MAP.get(overall),
    )
