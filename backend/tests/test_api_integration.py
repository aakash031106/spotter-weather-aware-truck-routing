"""End-to-end API integration tests with realistic mocked external HTTP calls."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

from routing.checkpoints import METERS_PER_MILE


@pytest.fixture(autouse=True)
def _clear_cache() -> None:
    cache.clear()


@pytest.mark.django_db
def test_health_endpoint() -> None:
    client = APIClient()
    resp = client.get("/api/health/")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"
    assert resp.json()["database"] == "connected"


@pytest.mark.django_db
def test_plan_routes_validation_errors() -> None:
    client = APIClient()
    resp = client.post(
        "/api/routes/plan/",
        {
            "origin": "Chicago, IL",
            "destination": "Chicago, IL",
            "departure_time": "2026-12-17T12:00:00Z",
            "load_weight_lb": -10,
            "checkpoint_spacing_miles": 15,
        },
        format="json",
    )
    assert resp.status_code == 400


@pytest.mark.django_db
def test_plan_routes_full_workflow_and_history() -> None:
    client = APIClient()
    base_dt = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)

    def _osrm_route(lon_mid_offset: float, dur_min: float, summary: str) -> dict:
        coords = [[-87.6298, 41.8781], [-85.3, 41.9 + lon_mid_offset], [-83.0458, 42.3314]]
        return {
            "distance": 100.0 * METERS_PER_MILE,
            "duration": dur_min * 60.0,
            "geometry": {"type": "LineString", "coordinates": coords},
            "legs": [
                {
                    "summary": summary,
                    "steps": [
                        {
                            "distance": 50.0 * METERS_PER_MILE,
                            "duration": (dur_min * 0.5) * 60.0,
                            "geometry": {"type": "LineString", "coordinates": coords[:2]},
                        },
                        {
                            "distance": 50.0 * METERS_PER_MILE,
                            "duration": (dur_min * 0.5) * 60.0,
                            "geometry": {"type": "LineString", "coordinates": coords[1:]},
                        },
                    ],
                }
            ],
        }

    # Build 60 hours of hourly Open-Meteo slots
    times = [(base_dt + timedelta(hours=h)).strftime("%Y-%m-%dT%H:00") for h in range(60)]

    class FakeResponse:
        def __init__(self, payload: dict | list):
            self._payload = payload

        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict | list:
            return self._payload

    def fake_requests_get(url: str, params=None, headers=None, timeout=None):
        if "photon.komoot.io" in url:
            q = (params or {}).get("q", "")
            if "Chicago" in q:
                return FakeResponse(
                    {
                        "features": [
                            {
                                "geometry": {"coordinates": [-87.6298, 41.8781]},
                                "properties": {"name": "Chicago", "state": "Illinois", "country": "United States"},
                            }
                        ]
                    }
                )
            return FakeResponse(
                {
                    "features": [
                        {
                            "geometry": {"coordinates": [-83.0458, 42.3314]},
                            "properties": {"name": "Detroit", "state": "Michigan", "country": "United States"},
                        }
                    ]
                }
            )
        if "router.project-osrm.org" in url:
            # Return 2 alternatives first, then 1 via-route on fallback call to test 3-route guarantee
            if ";" in url and url.count(";") == 1:
                return FakeResponse(
                    {
                        "code": "Ok",
                        "routes": [
                            _osrm_route(0.0, 120.0, "I-94 E"),
                            _osrm_route(0.45, 135.0, "I-80 E / I-75 N"),
                        ],
                    }
                )
            return FakeResponse(
                {
                    "code": "Ok",
                    "routes": [_osrm_route(-0.45, 145.0, "US-12 E")],
                }
            )
        if "open-meteo.com" in url:
            lats = (params or {}).get("latitude", "").split(",")
            items = []
            for lat_str in lats:
                lat_val = float(lat_str)
                # Give northern corridor (lat > 42.2) high wind 38 mph -> with 45k lb load becomes SEVERE!
                wind = 38.0 if lat_val > 42.2 and lat_val < 42.32 else 14.0
                items.append(
                    {
                        "hourly_units": {
                            "wind_speed_10m": "mph",
                            "rain": "inch",
                            "snowfall": "inch",
                            "temperature_2m": "°F",
                        },
                        "hourly": {
                            "time": times,
                            "wind_speed_10m": [wind] * len(times),
                            "rain": [0.02] * len(times),
                            "snowfall": [0.0] * len(times),
                            "temperature_2m": [34.0] * len(times),
                        },
                    }
                )
            return FakeResponse(items if len(items) > 1 else items[0])
        raise AssertionError(f"Unexpected URL in test: {url}")

    with patch("routing.geocoding.requests.get", side_effect=fake_requests_get), patch(
        "routing.service.requests.get", side_effect=fake_requests_get
    ), patch("weather.service.requests.get", side_effect=fake_requests_get):
        resp = client.post(
            "/api/routes/plan/",
            {
                "origin": "Chicago, IL",
                "destination": "Detroit, MI",
                "departure_time": base_dt.isoformat(),
                "load_weight_lb": 45000,
                "checkpoint_spacing_miles": 25,
            },
            format="json",
        )

    assert resp.status_code == 200
    body = resp.json()
    assert len(body["routes"]) == 3
    strategies = {r["alternative_strategy"] for r in body["routes"]}
    assert "osrm_direct" in strategies
    assert "osrm_via_waypoint" in strategies
    assert body["recommendation"]["all_routes_unsafe"] is False
    assert body["recommendation"]["recommended_route_id"] is not None
    assert len(body["heatmap_timeline"]["frames"]) == 49
    assert body["search_id"] is not None

    # Verify history and detail endpoints
    hist_resp = client.get("/api/routes/history/")
    assert hist_resp.status_code == 200
    assert len(hist_resp.json()["history"]) == 1

    detail_resp = client.get(f"/api/routes/{body['search_id']}/")
    assert detail_resp.status_code == 200
    assert detail_resp.json()["origin"]["display_name"] == "Chicago, Illinois, United States"
