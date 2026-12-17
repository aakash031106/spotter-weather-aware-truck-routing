"""Routing service using OSRM with real via-waypoint alternative fallback and caching."""

from __future__ import annotations

import hashlib
import logging
import math
from dataclasses import dataclass
from typing import Any

import requests
from django.conf import settings
from django.core.cache import cache

from .checkpoints import haversine_miles
from .geocoding import GeocodedLocation

logger = logging.getLogger(__name__)


class RoutingError(Exception):
    """Raised when routes cannot be retrieved from the routing provider."""


@dataclass(frozen=True)
class NormalizedRoute:
    id: str
    name: str
    corridor_summary: str
    provider: str
    alternative_strategy: str  # "osrm_direct" or "osrm_via_waypoint"
    raw_route: dict[str, Any]
    geometry_latlon: list[list[float]]  # [[lat, lon], ...] for frontend Leaflet


def _extract_corridor_summary(raw_route: dict[str, Any]) -> str:
    legs = raw_route.get("legs") or []
    parts: list[str] = []
    for leg in legs:
        summary = str(leg.get("summary", "")).strip()
        if not summary:
            continue
        for token in summary.split(","):
            cleaned = token.strip()
            if cleaned and cleaned not in parts:
                parts.append(cleaned)
    return ", ".join(parts) if parts else "Highway Corridor"


def _downsample_latlon(coords_lonlat: list[list[float]], max_points: int = 350) -> list[list[float]]:
    if not coords_lonlat:
        return []
    n = len(coords_lonlat)
    if n <= max_points:
        return [[round(float(c[1]), 5), round(float(c[0]), 5)] for c in coords_lonlat]
    step = (n - 1) / (max_points - 1)
    sampled: list[list[float]] = []
    for i in range(max_points):
        idx = min(n - 1, int(round(i * step)))
        c = coords_lonlat[idx]
        sampled.append([round(float(c[1]), 5), round(float(c[0]), 5)])
    return sampled


def _sample_signature(raw_route: dict[str, Any], k: int = 12) -> list[tuple[float, float]]:
    coords = (raw_route.get("geometry") or {}).get("coordinates") or []
    if not coords:
        return []
    n = len(coords)
    if n <= k:
        return [(float(c[1]), float(c[0])) for c in coords]
    return [
        (float(coords[int(i * (n - 1) / (k - 1))][1]), float(coords[int(i * (n - 1) / (k - 1))][0]))
        for i in range(k)
    ]


def _is_valid_route_geometry(raw_route: dict[str, Any]) -> bool:
    coords = (raw_route.get("geometry") or {}).get("coordinates") or []
    distance = float(raw_route.get("distance") or 0.0)
    duration = float(raw_route.get("duration") or 0.0)
    return len(coords) >= 2 and distance > 0.0 and duration > 0.0


def _routes_are_distinct(candidate: dict[str, Any], existing: list[dict[str, Any]]) -> bool:
    if not _is_valid_route_geometry(candidate):
        return False
    cand_sig = _sample_signature(candidate)
    if not cand_sig:
        return False
    cand_dist = float(candidate.get("distance") or 0.0)
    for ex in existing:
        ex_sig = _sample_signature(ex)
        if not ex_sig:
            continue
        # Average lateral separation across sampled interior points
        interior = range(1, min(len(cand_sig), len(ex_sig)) - 1)
        if not interior:
            continue
        max_sep_miles = max(
            haversine_miles(cand_sig[i][0], cand_sig[i][1], ex_sig[i][0], ex_sig[i][1])
            for i in interior
        )
        dist_diff_ratio = abs(cand_dist - float(ex.get("distance") or 0.0)) / max(cand_dist, 1.0)
        if max_sep_miles < 2.5 and dist_diff_ratio < 0.03:
            return False
    return True


def _query_osrm(waypoints: list[tuple[float, float]], alternatives: int = 1) -> list[dict[str, Any]]:
    coord_str = ";".join(f"{lon:.6f},{lat:.6f}" for lat, lon in waypoints)
    url = f"{settings.OSRM_BASE_URL}/route/v1/driving/{coord_str}"
    params: dict[str, Any] = {
        "steps": "true",
        "geometries": "geojson",
        "overview": "full",
    }
    if alternatives > 1:
        params["alternatives"] = str(alternatives)
    else:
        params["alternatives"] = "false"

    resp = requests.get(
        url,
        params=params,
        headers={"User-Agent": settings.GEOCODER_USER_AGENT},
        timeout=15,
    )
    resp.raise_for_status()
    payload = resp.json()
    if payload.get("code") != "Ok":
        raise RoutingError(f"OSRM error: {payload.get('message') or payload.get('code')}")
    return list(payload.get("routes") or [])


def _perpendicular_via_points(
    origin: GeocodedLocation,
    destination: GeocodedLocation,
) -> list[tuple[float, float]]:
    """
    Compute valid geographic via-waypoints offset perpendicular to the origin->destination
    corridor to discover genuine alternative highway corridors via OSRM when
    OSRM's built-in alternatives returns fewer than 3 routes.
    """
    mid_lat = (origin.lat + destination.lat) / 2.0
    mid_lon = (origin.lon + destination.lon) / 2.0
    corridor_miles = max(10.0, haversine_miles(origin.lat, origin.lon, destination.lat, destination.lon))

    # Scale offset proportionally to trip length (clamped 8 to 75 miles)
    lat_scale = 69.0
    lon_scale = max(15.0, 69.0 * math.cos(math.radians(mid_lat)))
    dx_miles = (destination.lon - origin.lon) * lon_scale
    dy_miles = (destination.lat - origin.lat) * lat_scale
    norm = math.hypot(dx_miles, dy_miles) or 1.0
    ux, uy = -dy_miles / norm, dx_miles / norm  # unit perpendicular vector

    offsets = []
    for frac in (0.14, -0.14, 0.25, -0.25):
        offset_miles = max(8.0, min(75.0, corridor_miles * abs(frac))) * (1 if frac > 0 else -1)
        via_lat = max(-85.0, min(85.0, mid_lat + (uy * offset_miles) / lat_scale))
        via_lon = max(-179.9, min(179.9, mid_lon + (ux * offset_miles) / lon_scale))
        offsets.append((via_lat, via_lon))
    return offsets


def fetch_three_routes(
    origin: GeocodedLocation,
    destination: GeocodedLocation,
) -> tuple[list[NormalizedRoute], list[str]]:
    """
    Retrieve up to 3 genuinely distinct driving routes between origin and destination.
    Returns (normalized_routes, notes).
    """
    cache_key = (
        "routes:v2:"
        + hashlib.sha256(
            f"{origin.lat:.4f},{origin.lon:.4f}->{destination.lat:.4f},{destination.lon:.4f}".encode("utf-8")
        ).hexdigest()
    )
    cached = cache.get(cache_key)
    if cached is not None:
        return [NormalizedRoute(**r) for r in cached["routes"]], list(cached["notes"])

    notes: list[str] = []
    try:
        raw_routes = _query_osrm(
            [(origin.lat, origin.lon), (destination.lat, destination.lon)],
            alternatives=3,
        )
    except requests.RequestException as exc:
        raise RoutingError(f"Routing service unavailable: {exc}") from exc

    selected: list[tuple[dict[str, Any], str]] = []
    for r in raw_routes:
        if not _is_valid_route_geometry(r):
            continue
        if not selected or _routes_are_distinct(r, [s[0] for s in selected]):
            selected.append((r, "osrm_direct"))
        if len(selected) == 3:
            break

    # If OSRM returned fewer than 3 distinct routes, query real OSRM via-waypoint corridors
    direct_count = len(selected)
    if len(selected) < 3:
        for via_lat, via_lon in _perpendicular_via_points(origin, destination):
            if len(selected) >= 3:
                break
            try:
                via_routes = _query_osrm(
                    [(origin.lat, origin.lon), (via_lat, via_lon), (destination.lat, destination.lon)],
                    alternatives=1,
                )
            except (requests.RequestException, RoutingError):
                continue
            for vr in via_routes:
                if not _is_valid_route_geometry(vr):
                    continue
                # Avoid extreme detours (> 1.65x primary route distance)
                primary_dist = float(selected[0][0]["distance"]) if selected else float(vr["distance"])
                if float(vr["distance"]) <= primary_dist * 1.65 and _routes_are_distinct(
                    vr, [s[0] for s in selected]
                ):
                    selected.append((vr, "osrm_via_waypoint"))
                    break

        if len(selected) > direct_count:
            notes.append(
                f"OSRM returned {direct_count} direct route(s); {len(selected) - direct_count} additional real road-network corridor(s) were discovered via perpendicular highway offset waypoints."
            )

    if len(selected) < 3:
        notes.append(
            f"Only {len(selected)} genuinely distinct drivable corridor(s) within reasonable detour limits exist between these coordinates."
        )

    normalized: list[NormalizedRoute] = []
    for idx, (raw, strategy) in enumerate(selected[:3]):
        corridor = _extract_corridor_summary(raw)
        coords = (raw.get("geometry") or {}).get("coordinates") or []
        label_prefix = f"Route {idx + 1}"
        name = f"{label_prefix} ({corridor})" if corridor != "Highway Corridor" else label_prefix
        normalized.append(
            NormalizedRoute(
                id=f"route-{idx + 1}",
                name=name,
                corridor_summary=corridor,
                provider="osrm",
                alternative_strategy=strategy,
                raw_route=raw,
                geometry_latlon=_downsample_latlon(coords),
            )
        )

    cache.set(
        cache_key,
        {
            "routes": [
                {
                    "id": r.id,
                    "name": r.name,
                    "corridor_summary": r.corridor_summary,
                    "provider": r.provider,
                    "alternative_strategy": r.alternative_strategy,
                    "raw_route": r.raw_route,
                    "geometry_latlon": r.geometry_latlon,
                }
                for r in normalized
            ],
            "notes": notes,
        },
        timeout=900,
    )
    return normalized, notes
