"""
Lexicographic route recommendation engine.

Strict priority order (Spotter AI specification):
1. Fewest SEVERE miles
2. Fewest HIGH miles
3. Lowest average risk
4. Shortest travel time

Safety rules:
- Routes containing NO_TRAVEL segments are flagged unsafe and NEVER recommended as safe.
- If all routes contain NO_TRAVEL conditions, no route is recommended as safe and a clear warning is returned.
- Routes with missing forecast data (UNKNOWN checkpoints) communicate uncertainty clearly and
  do not outrank an equally safe, fully assessed route.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class RecommendationResult:
    recommended_route_id: str | None
    all_routes_unsafe: bool
    summary_headline: str
    summary_reason: str
    ranked_route_ids: list[str]
    route_annotations: dict[str, dict[str, Any]]


def _rank_key(route: dict[str, Any]) -> tuple[Any, ...]:
    summary = route["risk_summary"]
    is_safe = bool(summary["is_safe"])
    # Fully-assessed safe routes beat partially-assessed safe routes only after safety,
    # while still keeping NO_TRAVEL strictly last.
    avg_risk = summary["average_risk_score"]
    avg_risk_sort = avg_risk if avg_risk is not None else 999.0
    no_travel_miles = float(summary.get("no_travel_miles", 0.0))
    no_travel_segments = int(summary.get("no_travel_segments", 0))
    unknown_miles = float(summary.get("unknown_miles", 0.0))

    return (
        0 if is_safe else 1,
        no_travel_segments,
        round(no_travel_miles, 4),
        round(float(summary["severe_miles"]), 4),
        round(float(summary["high_risk_miles"]), 4),
        round(avg_risk_sort, 4),
        round(float(route["duration_minutes"]), 4),
        round(unknown_miles, 4),
    )


def _format_duration(minutes: float) -> str:
    total_mins = int(round(minutes))
    hours, mins = divmod(total_mins, 60)
    if hours <= 0:
        return f"{mins}m"
    return f"{hours}h {mins}m"


def _build_route_reason(route: dict[str, Any], is_recommended: bool, runner_up: dict[str, Any] | None) -> str:
    s = route["risk_summary"]
    duration_str = _format_duration(route["duration_minutes"])
    avg_str = f"{s['average_risk_score']:.2f}" if s["average_risk_score"] is not None else "N/A"

    if not s["is_safe"]:
        return (
            f"Unsafe — contains {s['no_travel_segments']} NO TRAVEL segment(s) "
            f"({s['no_travel_miles']:.1f} mi). Do not dispatch."
        )

    parts: list[str] = []
    if is_recommended:
        parts.append(
            f"Recommended: {s['severe_miles']:.1f} severe mi, {s['high_risk_miles']:.1f} high-risk mi, "
            f"avg risk {avg_str}/5.0, travel time {duration_str}."
        )
        if runner_up is not None:
            rs = runner_up["risk_summary"]
            if not rs["is_safe"]:
                parts.append(f"Avoids NO TRAVEL hazards present on {runner_up['name']}.")
            elif s["severe_miles"] < rs["severe_miles"]:
                diff = rs["severe_miles"] - s["severe_miles"]
                parts.append(f"Saves {diff:.1f} severe mi vs {runner_up['name']}.")
            elif s["high_risk_miles"] < rs["high_risk_miles"]:
                diff = rs["high_risk_miles"] - s["high_risk_miles"]
                parts.append(f"Avoids {diff:.1f} high-risk mi vs {runner_up['name']}.")
            elif (
                s["average_risk_score"] is not None
                and rs["average_risk_score"] is not None
                and s["average_risk_score"] < rs["average_risk_score"]
            ):
                parts.append(
                    f"Lower average corridor risk ({avg_str} vs {rs['average_risk_score']:.2f}) than {runner_up['name']}."
                )
            else:
                parts.append(
                    f"Fastest among tied risk profiles ({duration_str} vs {_format_duration(runner_up['duration_minutes'])})."
                )
    else:
        parts.append(
            f"{s['severe_miles']:.1f} severe mi, {s['high_risk_miles']:.1f} high-risk mi, "
            f"avg risk {avg_str}/5.0, {duration_str}."
        )

    if s["has_incomplete_forecast"]:
        parts.append(
            f"Note: {s['unknown_checkpoints']} checkpoint(s) ({s['unknown_miles']:.1f} mi) lack forecast coverage ({s['assessed_coverage_pct']:.0f}% assessed)."
        )
    return " ".join(parts)


def rank_and_recommend_routes(routes: list[dict[str, Any]]) -> RecommendationResult:
    """
    Rank candidate routes using strict lexicographic priority and return
    the recommendation result plus per-route annotations.
    """
    if not routes:
        return RecommendationResult(
            recommended_route_id=None,
            all_routes_unsafe=True,
            summary_headline="No routes available",
            summary_reason="The routing provider returned no drivable routes for this origin and destination.",
            ranked_route_ids=[],
            route_annotations={},
        )

    sorted_routes = sorted(routes, key=_rank_key)
    ranked_ids = [r["id"] for r in sorted_routes]
    best = sorted_routes[0]
    best_summary = best["risk_summary"]

    all_unsafe = not any(r["risk_summary"]["is_safe"] for r in sorted_routes)
    recommended_id = None if all_unsafe else best["id"]
    runner_up = sorted_routes[1] if len(sorted_routes) > 1 else None

    annotations: dict[str, dict[str, Any]] = {}
    for idx, route in enumerate(sorted_routes):
        is_rec = (not all_unsafe) and (route["id"] == recommended_id)
        reason = _build_route_reason(
            route,
            is_recommended=is_rec,
            runner_up=runner_up if is_rec else None,
        )
        annotations[route["id"]] = {
            "rank": idx + 1,
            "is_recommended": is_rec,
            "recommendation_reason": reason,
        }

    if all_unsafe:
        headline = "No Safe Route Available — All Routes Flagged NO TRAVEL"
        summary_reason = (
            "Every route option contains at least one NO TRAVEL weather or wind-load segment. "
            "Delay departure until conditions subside."
        )
    elif best_summary["has_incomplete_forecast"]:
        if best_summary["assessed_coverage_pct"] <= 0:
            headline = f"{best['name']} — Insufficient Weather Coverage (0% Assessed)"
        else:
            headline = (
                f"{best['name']} Recommended (Provisional — {best_summary['assessed_coverage_pct']:.0f}% Assessed)"
            )
        summary_reason = annotations[best["id"]]["recommendation_reason"]
    else:
        headline = f"{best['name']} Recommended"
        summary_reason = annotations[best["id"]]["recommendation_reason"]

    return RecommendationResult(
        recommended_route_id=recommended_id,
        all_routes_unsafe=all_unsafe,
        summary_headline=headline,
        summary_reason=summary_reason,
        ranked_route_ids=ranked_ids,
        route_annotations=annotations,
    )
