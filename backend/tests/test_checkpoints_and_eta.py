"""Tests for checkpoint generation, geometry interpolation, and step-accurate ETAs."""

from __future__ import annotations

from datetime import datetime, timezone

import pytest

from routing.checkpoints import METERS_PER_MILE, generate_route_checkpoints
from routing.service import _extract_corridor_summary, _is_valid_route_geometry, _routes_are_distinct
from weather.service import HourlyWeatherPoint, PointForecastSeries, lookup_weather_at_time


def _make_two_step_route() -> dict:
    """
    Construct a synthetic 50-mile straight route along latitude ~41.8781 with two steps:
    - Step 1: ~25 miles taking 60 minutes (slow urban traffic)
    - Step 2: ~25 miles taking 25 minutes (fast interstate)
    Total = 50 miles, 85 minutes.
    """
    # At lat 41.8781, 1 deg lon ~ 51.45 miles -> 25 miles ~ 0.4859 deg lon
    lon0, lat0 = -88.0, 41.8781
    lon1 = lon0 + 0.4859
    lon2 = lon1 + 0.4859
    return {
        "distance": 50.0 * METERS_PER_MILE,
        "duration": 85.0 * 60.0,
        "geometry": {
            "type": "LineString",
            "coordinates": [[lon0, lat0], [lon1, lat0], [lon2, lat0]],
        },
        "legs": [
            {
                "steps": [
                    {
                        "distance": 25.0 * METERS_PER_MILE,
                        "duration": 60.0 * 60.0,
                        "geometry": {
                            "type": "LineString",
                            "coordinates": [[lon0, lat0], [lon1, lat0]],
                        },
                    },
                    {
                        "distance": 25.0 * METERS_PER_MILE,
                        "duration": 25.0 * 60.0,
                        "geometry": {
                            "type": "LineString",
                            "coordinates": [[lon1, lat0], [lon2, lat0]],
                        },
                    },
                ]
            }
        ],
    }


@pytest.mark.parametrize("spacing", [10, 25, 50])
def test_checkpoint_spacing_and_destination(spacing: int) -> None:
    raw = _make_two_step_route()
    dep = datetime(2026, 12, 17, 12, 0, tzinfo=timezone.utc)
    checkpoints, total_miles, total_minutes = generate_route_checkpoints(raw, spacing, dep)

    assert total_miles == 50.0
    assert total_minutes == 85.0
    assert checkpoints[0].distance_miles == 0.0
    assert checkpoints[0].is_origin is True
    assert checkpoints[-1].distance_miles == 50.0
    assert checkpoints[-1].is_destination is True

    expected_count = {10: 6, 25: 3, 50: 2}[spacing]
    assert len(checkpoints) == expected_count


def test_step_accurate_eta_not_naive_uniform() -> None:
    raw = _make_two_step_route()
    dep = datetime(2026, 12, 17, 12, 0, tzinfo=timezone.utc)
    checkpoints, _, _ = generate_route_checkpoints(raw, 25, dep)

    # Midpoint at 25 miles should arrive at +60 minutes (13:00Z), NOT +42.5 minutes!
    mid_cp = checkpoints[1]
    assert mid_cp.distance_miles == 25.0
    assert mid_cp.cumulative_duration_seconds == pytest.approx(3600.0, abs=5.0)
    assert mid_cp.eta_iso == "2026-12-17T13:00:00Z"

    # Destination at 50 miles should arrive at +85 minutes (13:25Z)
    end_cp = checkpoints[2]
    assert end_cp.eta_iso == "2026-12-17T13:25:00Z"


def test_weather_lookup_respects_forecast_horizon() -> None:
    pt = HourlyWeatherPoint(
        timestamp_utc="2026-12-17T13:00:00Z",
        wind_mph=18.0,
        rain_in_hr=0.0,
        snow_in_hr=0.0,
        temperature_f=34.0,
        provider="open-meteo",
    )
    eh = int(round(datetime(2026, 12, 17, 13, 0, tzinfo=timezone.utc).timestamp() / 3600.0))
    series = PointForecastSeries(
        lat=41.88,
        lon=-87.52,
        provider="open-meteo",
        slots={eh: pt},
        min_epoch_hour=eh,
        max_epoch_hour=eh,
    )
    fmap = {(41.88, -87.52): series}

    found, avail = lookup_weather_at_time(fmap, 41.8781, -87.514, "2026-12-17T13:15:00Z")
    assert avail is True
    assert found is not None and found.wind_mph == 18.0

    # Far future outside horizon -> unavailable
    missing, avail_future = lookup_weather_at_time(fmap, 41.8781, -87.514, "2027-01-15T13:00:00Z")
    assert avail_future is False
    assert missing is None


def test_corridor_summary_deduplicates_repeated_highway_names() -> None:
    raw = {"legs": [{"summary": "Dwight D. Eisenhower Highway, Dwight D. Eisenhower Highway"}]}
    assert _extract_corridor_summary(raw) == "Dwight D. Eisenhower Highway"


def test_route_geometry_validation_and_distinctness() -> None:
    invalid_empty = {"distance": 1000, "duration": 60, "geometry": {"coordinates": [[-87.6, 41.8]]}}
    assert _is_valid_route_geometry(invalid_empty) is False

    base = {
        "distance": 100000.0,
        "duration": 3600.0,
        "geometry": {"coordinates": [[-87.6, 41.8], [-85.3, 41.9], [-83.0, 42.3]]},
    }
    near_dup = {
        "distance": 100500.0,
        "duration": 3620.0,
        "geometry": {"coordinates": [[-87.6, 41.8], [-85.301, 41.901], [-83.0, 42.3]]},
    }
    distinct = {
        "distance": 112000.0,
        "duration": 4100.0,
        "geometry": {"coordinates": [[-87.6, 41.8], [-85.3, 42.5], [-83.0, 42.3]]},
    }
    assert _is_valid_route_geometry(base) is True
    assert _routes_are_distinct(near_dup, [base]) is False
    assert _routes_are_distinct(distinct, [base]) is True
