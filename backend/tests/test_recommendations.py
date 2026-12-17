"""Tests for strict lexicographic route ranking and NO TRAVEL safety rules."""

from __future__ import annotations

from recommendations.ranker import rank_and_recommend_routes


def _make_route(
    rid: str,
    name: str,
    severe: float,
    high: float,
    avg: float | None,
    duration_min: float,
    no_travel_seg: int = 0,
    no_travel_mi: float = 0.0,
    unknown_cp: int = 0,
    unknown_mi: float = 0.0,
) -> dict:
    return {
        "id": rid,
        "name": name,
        "duration_minutes": duration_min,
        "risk_summary": {
            "severe_miles": severe,
            "high_risk_miles": high,
            "average_risk_score": avg,
            "no_travel_segments": no_travel_seg,
            "no_travel_miles": no_travel_mi,
            "unknown_checkpoints": unknown_cp,
            "unknown_miles": unknown_mi,
            "assessed_coverage_pct": 100.0 if unknown_cp == 0 else 60.0,
            "is_safe": no_travel_seg == 0,
            "has_incomplete_forecast": unknown_cp > 0,
        },
    }


def test_lexicographic_priority_1_fewest_severe_miles() -> None:
    r1 = _make_route("r1", "Route 1", severe=20.0, high=0.0, avg=1.5, duration_min=180.0)
    r2 = _make_route("r2", "Route 2", severe=10.0, high=50.0, avg=2.8, duration_min=300.0)
    res = rank_and_recommend_routes([r1, r2])
    assert res.recommended_route_id == "r2"


def test_lexicographic_priority_2_fewest_high_miles() -> None:
    r1 = _make_route("r1", "Route 1", severe=10.0, high=30.0, avg=1.8, duration_min=180.0)
    r2 = _make_route("r2", "Route 2", severe=10.0, high=15.0, avg=2.4, duration_min=260.0)
    res = rank_and_recommend_routes([r1, r2])
    assert res.recommended_route_id == "r2"


def test_lexicographic_priority_3_lowest_average_risk() -> None:
    r1 = _make_route("r1", "Route 1", severe=0.0, high=10.0, avg=2.1, duration_min=180.0)
    r2 = _make_route("r2", "Route 2", severe=0.0, high=10.0, avg=1.6, duration_min=240.0)
    res = rank_and_recommend_routes([r1, r2])
    assert res.recommended_route_id == "r2"


def test_lexicographic_priority_4_shortest_travel_time() -> None:
    r1 = _make_route("r1", "Route 1", severe=0.0, high=0.0, avg=1.2, duration_min=220.0)
    r2 = _make_route("r2", "Route 2", severe=0.0, high=0.0, avg=1.2, duration_min=195.0)
    res = rank_and_recommend_routes([r1, r2])
    assert res.recommended_route_id == "r2"


def test_no_travel_route_is_never_recommended_as_safe() -> None:
    unsafe_fast = _make_route(
        "r1", "Route 1", severe=0.0, high=0.0, avg=1.1, duration_min=120.0, no_travel_seg=1, no_travel_mi=10.0
    )
    safe_longer = _make_route(
        "r2", "Route 2", severe=10.0, high=20.0, avg=2.2, duration_min=300.0
    )
    res = rank_and_recommend_routes([unsafe_fast, safe_longer])
    assert res.all_routes_unsafe is False
    assert res.recommended_route_id == "r2"
    assert res.route_annotations["r1"]["is_recommended"] is False


def test_all_routes_no_travel_flags_unsafe() -> None:
    r1 = _make_route("r1", "Route 1", severe=0.0, high=0.0, avg=2.5, duration_min=180.0, no_travel_seg=1, no_travel_mi=25.0)
    r2 = _make_route("r2", "Route 2", severe=0.0, high=0.0, avg=3.0, duration_min=200.0, no_travel_seg=2, no_travel_mi=50.0)
    res = rank_and_recommend_routes([r1, r2])
    assert res.all_routes_unsafe is True
    assert res.recommended_route_id is None
    assert "NO TRAVEL" in res.summary_headline
