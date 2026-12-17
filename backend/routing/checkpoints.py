"""Checkpoint spacing, geometry interpolation, and step-accurate ETA engine."""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

METERS_PER_MILE = 1609.344
EARTH_RADIUS_MILES = 3958.7613


@dataclass(frozen=True)
class RoutePoint:
    lat: float
    lon: float
    cum_miles: float
    cum_seconds: float


@dataclass(frozen=True)
class CheckpointSample:
    index: int
    distance_miles: float
    lat: float
    lon: float
    cumulative_duration_seconds: float
    eta_iso: str
    is_origin: bool
    is_destination: bool


def haversine_miles(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in miles between two WGS84 points."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lam = math.radians(lon2 - lon1)
    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lam / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return EARTH_RADIUS_MILES * c


def build_timed_route_profile(raw_route: dict) -> tuple[list[RoutePoint], float, float]:
    """
    Build a cumulative (distance_miles, duration_seconds) vertex profile from OSRM
    legs/steps when available, falling back cleanly to overall route geometry.
    """
    total_distance_miles = float(raw_route["distance"]) / METERS_PER_MILE
    total_duration_seconds = float(raw_route["duration"])

    legs = raw_route.get("legs") or []
    profile: list[RoutePoint] = []
    cum_miles = 0.0
    cum_seconds = 0.0

    for leg in legs:
        steps = leg.get("steps") or []
        for step in steps:
            step_coords = (step.get("geometry") or {}).get("coordinates") or []
            step_duration = float(step.get("duration") or 0.0)
            if len(step_coords) < 2:
                cum_seconds += step_duration
                continue

            # Measure geometric length of this step so we apportion step_duration smoothly
            seg_lengths: list[float] = []
            step_geo_miles = 0.0
            for i in range(len(step_coords) - 1):
                lon1, lat1 = float(step_coords[i][0]), float(step_coords[i][1])
                lon2, lat2 = float(step_coords[i + 1][0]), float(step_coords[i + 1][1])
                seg_mi = haversine_miles(lat1, lon1, lat2, lon2)
                seg_lengths.append(seg_mi)
                step_geo_miles += seg_mi

            if not profile:
                lon0, lat0 = float(step_coords[0][0]), float(step_coords[0][1])
                profile.append(RoutePoint(lat=lat0, lon=lon0, cum_miles=0.0, cum_seconds=0.0))

            for idx, seg_mi in enumerate(seg_lengths):
                lon_next, lat_next = float(step_coords[idx + 1][0]), float(step_coords[idx + 1][1])
                cum_miles += seg_mi
                if step_geo_miles > 0:
                    cum_seconds += step_duration * (seg_mi / step_geo_miles)
                elif idx == len(seg_lengths) - 1:
                    cum_seconds += step_duration
                profile.append(
                    RoutePoint(
                        lat=lat_next,
                        lon=lon_next,
                        cum_miles=cum_miles,
                        cum_seconds=cum_seconds,
                    )
                )

    if len(profile) >= 2 and profile[-1].cum_miles > 0:
        # Normalize cumulative distance & duration to match authoritative route totals
        scale_dist = total_distance_miles / profile[-1].cum_miles if total_distance_miles > 0 else 1.0
        scale_dur = (
            total_duration_seconds / profile[-1].cum_seconds
            if profile[-1].cum_seconds > 0 and total_duration_seconds > 0
            else 1.0
        )
        normalized = [
            RoutePoint(
                lat=pt.lat,
                lon=pt.lon,
                cum_miles=pt.cum_miles * scale_dist,
                cum_seconds=pt.cum_seconds * scale_dur,
            )
            for pt in profile
        ]
        return normalized, total_distance_miles, total_duration_seconds

    # Fallback: use overview geometry coordinates with proportional timing
    coords = (raw_route.get("geometry") or {}).get("coordinates") or []
    if len(coords) < 2:
        raise ValueError("Route geometry must contain at least two coordinates.")

    geo_miles = 0.0
    raw_points: list[tuple[float, float, float]] = [(float(coords[0][1]), float(coords[0][0]), 0.0)]
    for i in range(len(coords) - 1):
        lon1, lat1 = float(coords[i][0]), float(coords[i][1])
        lon2, lat2 = float(coords[i + 1][0]), float(coords[i + 1][1])
        geo_miles += haversine_miles(lat1, lon1, lat2, lon2)
        raw_points.append((lat2, lon2, geo_miles))

    scale_dist = total_distance_miles / geo_miles if geo_miles > 0 and total_distance_miles > 0 else 1.0
    effective_total_miles = total_distance_miles if total_distance_miles > 0 else geo_miles
    fallback_profile = [
        RoutePoint(
            lat=lat,
            lon=lon,
            cum_miles=d * scale_dist,
            cum_seconds=(
                total_duration_seconds * ((d * scale_dist) / effective_total_miles)
                if effective_total_miles > 0
                else 0.0
            ),
        )
        for lat, lon, d in raw_points
    ]
    return fallback_profile, effective_total_miles, total_duration_seconds


def _interpolate_at_mile(profile: list[RoutePoint], target_mile: float) -> RoutePoint:
    if target_mile <= 0.0:
        return profile[0]
    if target_mile >= profile[-1].cum_miles:
        return profile[-1]

    # Binary search for bracket
    lo, hi = 0, len(profile) - 1
    while lo + 1 < hi:
        mid = (lo + hi) // 2
        if profile[mid].cum_miles <= target_mile:
            lo = mid
        else:
            hi = mid

    p1 = profile[lo]
    p2 = profile[hi]
    span = p2.cum_miles - p1.cum_miles
    if span <= 1e-9:
        return p2
    t = (target_mile - p1.cum_miles) / span
    return RoutePoint(
        lat=p1.lat + (p2.lat - p1.lat) * t,
        lon=p1.lon + (p2.lon - p1.lon) * t,
        cum_miles=target_mile,
        cum_seconds=p1.cum_seconds + (p2.cum_seconds - p1.cum_seconds) * t,
    )


def generate_route_checkpoints(
    raw_route: dict,
    interval_miles: int,
    departure_utc: datetime,
) -> tuple[list[CheckpointSample], float, float]:
    """
    Sample checkpoints every `interval_miles` (10, 25, or 50) along the actual route
    geometry, always including origin (0 mi) and destination (total_distance_miles).
    """
    if interval_miles not in (10, 25, 50):
        raise ValueError("Checkpoint spacing must be 10, 25, or 50 miles.")

    if departure_utc.tzinfo is None:
        departure_utc = departure_utc.replace(tzinfo=timezone.utc)
    else:
        departure_utc = departure_utc.astimezone(timezone.utc)

    profile, total_miles, total_seconds = build_timed_route_profile(raw_route)

    sample_miles: list[float] = [0.0]
    cursor = float(interval_miles)
    while cursor < total_miles - 0.25:
        sample_miles.append(cursor)
        cursor += float(interval_miles)
    if total_miles > 0.05:
        sample_miles.append(total_miles)

    checkpoints: list[CheckpointSample] = []
    for idx, mile in enumerate(sample_miles):
        pt = _interpolate_at_mile(profile, mile)
        eta = departure_utc + timedelta(seconds=pt.cum_seconds)
        checkpoints.append(
            CheckpointSample(
                index=idx + 1,
                distance_miles=round(mile, 2),
                lat=round(pt.lat, 5),
                lon=round(pt.lon, 5),
                cumulative_duration_seconds=round(pt.cum_seconds, 1),
                eta_iso=eta.isoformat().replace("+00:00", "Z"),
                is_origin=(idx == 0),
                is_destination=(idx == len(sample_miles) - 1),
            )
        )
    return checkpoints, round(total_miles, 2), round(total_seconds / 60.0, 1)
