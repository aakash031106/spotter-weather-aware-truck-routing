"""Geocoding service using Photon (primary) with Nominatim fallback and caching."""

from __future__ import annotations

import hashlib
import logging
import re
from dataclasses import dataclass

import requests
from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger(__name__)

COORD_PATTERN = re.compile(r"^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$")


class GeocodingError(Exception):
    """Raised when an address cannot be resolved to valid coordinates."""


@dataclass(frozen=True)
class GeocodedLocation:
    query: str
    display_name: str
    lat: float
    lon: float
    provider: str


def _parse_direct_coordinates(query: str) -> GeocodedLocation | None:
    match = COORD_PATTERN.match(query)
    if not match:
        return None
    lat = float(match.group(1))
    lon = float(match.group(2))
    if -90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0:
        return GeocodedLocation(
            query=query,
            display_name=f"{lat:.4f}, {lon:.4f}",
            lat=lat,
            lon=lon,
            provider="direct_coordinates",
        )
    return None


def _geocode_photon(query: str, timeout: float = 8.0) -> GeocodedLocation | None:
    url = "https://photon.komoot.io/api/"
    headers = {"User-Agent": settings.GEOCODER_USER_AGENT}
    resp = requests.get(
        url,
        params={"q": query, "limit": 1, "lang": "en"},
        headers=headers,
        timeout=timeout,
    )
    resp.raise_for_status()
    data = resp.json()
    features = data.get("features") or []
    if not features:
        return None

    feat = features[0]
    coords = feat.get("geometry", {}).get("coordinates") or []
    if len(coords) < 2:
        return None
    lon, lat = float(coords[0]), float(coords[1])
    props = feat.get("properties") or {}
    label_parts = [
        props.get("name"),
        props.get("city"),
        props.get("state"),
        props.get("country"),
    ]
    # Deduplicate consecutive identical parts while keeping order
    deduped: list[str] = []
    for p in label_parts:
        if p and p not in deduped:
            deduped.append(str(p))
    display_name = ", ".join(deduped) if deduped else query
    return GeocodedLocation(
        query=query,
        display_name=display_name,
        lat=lat,
        lon=lon,
        provider="photon",
    )


def _geocode_nominatim(query: str, timeout: float = 8.0) -> GeocodedLocation | None:
    url = "https://nominatim.openstreetmap.org/search"
    headers = {"User-Agent": settings.GEOCODER_USER_AGENT}
    resp = requests.get(
        url,
        params={"q": query, "format": "jsonv2", "limit": 1},
        headers=headers,
        timeout=timeout,
    )
    resp.raise_for_status()
    items = resp.json()
    if not items:
        return None
    first = items[0]
    return GeocodedLocation(
        query=query,
        display_name=first.get("display_name") or query,
        lat=float(first["lat"]),
        lon=float(first["lon"]),
        provider="nominatim",
    )


def geocode_place(query: str) -> GeocodedLocation:
    """Resolve a place name, address, or 'lat, lon' string into coordinates."""
    cleaned = query.strip()
    if not cleaned:
        raise GeocodingError("Location query cannot be empty.")

    direct = _parse_direct_coordinates(cleaned)
    if direct is not None:
        return direct

    cache_key = f"geocode:v1:{hashlib.sha256(cleaned.lower().encode('utf-8')).hexdigest()}"
    cached = cache.get(cache_key)
    if cached is not None:
        return GeocodedLocation(**cached)

    errors: list[str] = []
    for provider_name, fn in (("photon", _geocode_photon), ("nominatim", _geocode_nominatim)):
        try:
            loc = fn(cleaned)
            if loc is not None:
                cache.set(
                    cache_key,
                    {
                        "query": loc.query,
                        "display_name": loc.display_name,
                        "lat": loc.lat,
                        "lon": loc.lon,
                        "provider": loc.provider,
                    },
                    timeout=86400,
                )
                return loc
        except requests.RequestException as exc:
            logger.warning("Geocoder %s failed for '%s': %s", provider_name, cleaned, exc)
            errors.append(f"{provider_name}: {exc}")

    detail = f" ({'; '.join(errors)})" if errors else ""
    raise GeocodingError(f"Could not geocode location '{cleaned}'{detail}.")
