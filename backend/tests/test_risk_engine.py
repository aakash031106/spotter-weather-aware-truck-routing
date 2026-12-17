"""Boundary and unit tests for weather classification, load overrides, and route risk aggregation."""

from __future__ import annotations

import pytest

from risk_engine.aggregation import aggregate_route_risk, compute_checkpoint_spans
from risk_engine.classifier import (
    RiskLevel,
    classify_rain,
    classify_snow,
    classify_wind,
    evaluate_checkpoint_risk,
)


@pytest.mark.parametrize(
    ("wind_mph", "expected"),
    [
        (0.0, RiskLevel.LOW),
        (24.99, RiskLevel.LOW),
        (25.0, RiskLevel.MODERATE),
        (34.99, RiskLevel.MODERATE),
        (35.0, RiskLevel.HIGH),
        (44.99, RiskLevel.HIGH),
        (45.0, RiskLevel.SEVERE),
        (54.99, RiskLevel.SEVERE),
        (55.0, RiskLevel.NO_TRAVEL),
        (75.0, RiskLevel.NO_TRAVEL),
        (None, RiskLevel.UNKNOWN),
    ],
)
def test_wind_thresholds(wind_mph: float | None, expected: RiskLevel) -> None:
    assert classify_wind(wind_mph) == expected


@pytest.mark.parametrize(
    ("rain_in_hr", "expected"),
    [
        (0.0, RiskLevel.LOW),
        (0.099, RiskLevel.LOW),
        (0.10, RiskLevel.MODERATE),
        (0.249, RiskLevel.MODERATE),
        (0.25, RiskLevel.HIGH),
        (0.499, RiskLevel.HIGH),
        (0.50, RiskLevel.SEVERE),
        (1.00, RiskLevel.SEVERE),
        (1.001, RiskLevel.NO_TRAVEL),
        (None, RiskLevel.UNKNOWN),
    ],
)
def test_rain_thresholds(rain_in_hr: float | None, expected: RiskLevel) -> None:
    assert classify_rain(rain_in_hr) == expected


@pytest.mark.parametrize(
    ("snow_in_hr", "expected"),
    [
        (0.0, RiskLevel.LOW),
        (0.499, RiskLevel.LOW),
        (0.5, RiskLevel.MODERATE),
        (0.999, RiskLevel.MODERATE),
        (1.0, RiskLevel.HIGH),
        (1.999, RiskLevel.HIGH),
        (2.0, RiskLevel.SEVERE),
        (3.0, RiskLevel.SEVERE),
        (3.001, RiskLevel.NO_TRAVEL),
        (None, RiskLevel.UNKNOWN),
    ],
)
def test_snow_thresholds(snow_in_hr: float | None, expected: RiskLevel) -> None:
    assert classify_snow(snow_in_hr) == expected


@pytest.mark.parametrize(
    ("wind_mph", "load_lb", "expected_risk", "expected_override"),
    [
        # Rule 1: >= 55 mph -> NO TRAVEL for any load (even 0 lb)
        (55.0, 0.0, RiskLevel.NO_TRAVEL, True),
        (55.0, 80000.0, RiskLevel.NO_TRAVEL, True),
        # Rule 2: 45 to <55 mph + >30,000 lb -> NO TRAVEL (boundary at 30,000)
        (45.0, 30000.0, RiskLevel.SEVERE, False),
        (45.0, 30001.0, RiskLevel.NO_TRAVEL, True),
        (54.99, 30001.0, RiskLevel.NO_TRAVEL, True),
        # Rule 3: 35 to <45 mph + >40,000 lb -> SEVERE (boundary at 40,000)
        (35.0, 40000.0, RiskLevel.HIGH, False),
        (35.0, 40001.0, RiskLevel.SEVERE, True),
        (44.99, 40001.0, RiskLevel.SEVERE, True),
        # Below 35 mph -> no load escalation
        (34.99, 80000.0, RiskLevel.MODERATE, False),
    ],
)
def test_load_overrides(
    wind_mph: float,
    load_lb: float,
    expected_risk: RiskLevel,
    expected_override: bool,
) -> None:
    result = evaluate_checkpoint_risk(
        wind_mph=wind_mph,
        rain_in_hr=0.0,
        snow_in_hr=0.0,
        load_weight_lb=load_lb,
        forecast_available=True,
    )
    assert result.overall_risk == expected_risk
    assert result.load_override_applied is expected_override


def test_combined_risk_never_downgrades_no_travel() -> None:
    # Low wind & snow, but rain > 1.00 in/hr -> NO TRAVEL must prevail
    res = evaluate_checkpoint_risk(
        wind_mph=5.0,
        rain_in_hr=1.05,
        snow_in_hr=0.0,
        load_weight_lb=20000.0,
    )
    assert res.overall_risk == RiskLevel.NO_TRAVEL

    # Load-triggered NO_TRAVEL with missing snow metric must still remain NO_TRAVEL
    res2 = evaluate_checkpoint_risk(
        wind_mph=48.0,
        rain_in_hr=0.0,
        snow_in_hr=None,
        load_weight_lb=35000.0,
    )
    assert res2.overall_risk == RiskLevel.NO_TRAVEL


def test_missing_weather_classified_as_unknown_never_low() -> None:
    res_unavailable = evaluate_checkpoint_risk(
        wind_mph=None,
        rain_in_hr=None,
        snow_in_hr=None,
        load_weight_lb=30000.0,
        forecast_available=False,
    )
    assert res_unavailable.overall_risk == RiskLevel.UNKNOWN
    assert res_unavailable.risk_score is None

    res_partial = evaluate_checkpoint_risk(
        wind_mph=10.0,
        rain_in_hr=None,
        snow_in_hr=0.0,
        load_weight_lb=30000.0,
        forecast_available=True,
    )
    assert res_partial.overall_risk == RiskLevel.UNKNOWN
    assert res_partial.has_missing_data is True


def test_checkpoint_spans_and_route_aggregation() -> None:
    spans = compute_checkpoint_spans([0.0, 25.0, 50.0, 60.0], 60.0)
    assert pytest.approx(sum(spans), rel=1e-6) == 60.0
    assert spans == [12.5, 25.0, 17.5, 5.0]

    checkpoints = [
        {"distance_miles": 0.0, "risk_level": "LOW"},
        {"distance_miles": 25.0, "risk_level": "HIGH"},
        {"distance_miles": 50.0, "risk_level": "SEVERE"},
        {"distance_miles": 60.0, "risk_level": "LOW"},
    ]
    summary = aggregate_route_risk(checkpoints, 60.0)
    assert summary.low_risk_miles == 17.5
    assert summary.high_risk_miles == 25.0
    assert summary.severe_miles == 17.5
    assert summary.is_safe is True
    assert summary.safety_status == "CAUTION"
    assert summary.affected_checkpoints == 2
