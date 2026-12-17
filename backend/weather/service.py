"""
Multi-provider weather forecast service with batching, unit normalization, caching,
and automatic fallbacks (Open-Meteo primary -> US NWS -> MET Norway).
"""

from __future__ import annotations

import logging
import re
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

import requests
from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger(__name__)

ISO_DURATION_RE = re.compile(r"^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$")


class WeatherServiceError(Exception):
    """Raised when weather retrieval encounters an unrecoverable error."""


@dataclass(frozen=True)
class HourlyWeatherPoint:
    timestamp_utc: str
    wind_mph: float | None
    rain_in_hr: float | None
    snow_in_hr: float | None
    temperature_f: float | None
    provider: str
    estimated_snow_from_liquid: bool = False


@dataclass(frozen=True)
class PointForecastSeries:
    lat: float
    lon: float
    provider: str
    slots: dict[int, HourlyWeatherPoint]  # key: epoch hour (int(ts // 3600))
    min_epoch_hour: int | None
    max_epoch_hour: int | None


def _parse_iso_utc(iso_str: str) -> datetime:
    cleaned = iso_str.strip()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    dt = datetime.fromisoformat(cleaned)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _epoch_hour(dt: datetime) -> int:
    return int(round(dt.timestamp() / 3600.0))


def _coord_key(lat: float, lon: float) -> tuple[float, float]:
    # Quantize to ~0.04 deg (~2.8 mi) to maximize spatial cache & batch deduplication
    return (round(lat * 25.0) / 25.0, round(lon * 25.0) / 25.0)


def _is_us_coordinate(lat: float, lon: float) -> bool:
    # Covers CONUS, Alaska, and Hawaii
    conus = 24.0 <= lat <= 49.6 and -125.0 <= lon <= -66.5
    alaska = 51.0 <= lat <= 71.5 and -170.0 <= lon <= -129.0
    hawaii = 18.5 <= lat <= 22.5 and -161.0 <= lon <= -154.0
    return conus or alaska or hawaii


def _convert_wind_to_mph(value: float | None, unit: str) -> float | None:
    if value is None:
        return None
    u = unit.lower()
    if "mph" in u or "mi/h" in u or "mi_h" in u:
        return float(value)
    if "km" in u:
        return float(value) * 0.621371192
    if "m/s" in u or "m_s" in u:
        return float(value) * 2.23693629
    if "kn" in u:
        return float(value) * 1.15077945
    return float(value)


def _convert_precip_to_inch(value: float | None, unit: str) -> float | None:
    if value is None:
        return None
    u = unit.lower()
    if "inch" in u or "in" == u:
        return float(value)
    if "cm" in u:
        return float(value) / 2.54
    if "mm" in u:
        return float(value) / 25.4
    return float(value)


def _convert_temp_to_f(value: float | None, unit: str) -> float | None:
    if value is None:
        return None
    u = unit.lower()
    if "f" in u:
        return float(value)
    return (float(value) * 9.0 / 5.0) + 32.0


def _fetch_open_meteo_batch(coords: list[tuple[float, float]]) -> dict[tuple[float, float], PointForecastSeries]:
    if not coords:
        return {}
    url = f"{settings.OPEN_METEO_BASE_URL}/forecast"
    params: dict[str, Any] = {
        "latitude": ",".join(f"{lat:.4f}" for lat, _ in coords),
        "longitude": ",".join(f"{lon:.4f}" for _, lon in coords),
        "hourly": "wind_speed_10m,rain,snowfall,temperature_2m",
        "wind_speed_unit": "mph",
        "precipitation_unit": "inch",
        "temperature_unit": "fahrenheit",
        "timezone": "UTC",
        "forecast_days": 16,
    }
    if settings.OPEN_METEO_API_KEY:
        params["apikey"] = settings.OPEN_METEO_API_KEY

    resp = requests.get(
        url,
        params=params,
        headers={"User-Agent": settings.WEATHER_USER_AGENT},
        timeout=12,
    )
    resp.raise_for_status()
    payload = resp.json()
    items = payload if isinstance(payload, list) else [payload]
    if len(items) != len(coords):
        raise WeatherServiceError("Open-Meteo batch response length mismatch.")

    results: dict[tuple[float, float], PointForecastSeries] = {}
    for coord, entry in zip(coords, items):
        if entry.get("error"):
            raise WeatherServiceError(str(entry.get("reason") or "Open-Meteo returned error"))
        hourly = entry.get("hourly") or {}
        units = entry.get("hourly_units") or {}
        times = hourly.get("time") or []
        winds = hourly.get("wind_speed_10m") or []
        rains = hourly.get("rain") or []
        snows = hourly.get("snowfall") or []
        temps = hourly.get("temperature_2m") or []

        wind_unit = str(units.get("wind_speed_10m", "mph"))
        rain_unit = str(units.get("rain", "inch"))
        snow_unit = str(units.get("snowfall", "inch"))
        temp_unit = str(units.get("temperature_2m", "°F"))

        slots: dict[int, HourlyWeatherPoint] = {}
        for i, t_str in enumerate(times):
            dt = _parse_iso_utc(t_str if "T" in t_str else f"{t_str}T00:00:00Z")
            eh = _epoch_hour(dt)
            w_val = _convert_wind_to_mph(winds[i] if i < len(winds) else None, wind_unit)
            r_val = _convert_precip_to_inch(rains[i] if i < len(rains) else None, rain_unit)
            s_val = _convert_precip_to_inch(snows[i] if i < len(snows) else None, snow_unit)
            temp_val = _convert_temp_to_f(temps[i] if i < len(temps) else None, temp_unit)
            slots[eh] = HourlyWeatherPoint(
                timestamp_utc=dt.isoformat().replace("+00:00", "Z"),
                wind_mph=round(w_val, 2) if w_val is not None else None,
                rain_in_hr=round(r_val, 3) if r_val is not None else None,
                snow_in_hr=round(s_val, 3) if s_val is not None else None,
                temperature_f=round(temp_val, 1) if temp_val is not None else None,
                provider="open-meteo",
            )

        keys = list(slots.keys())
        results[coord] = PointForecastSeries(
            lat=coord[0],
            lon=coord[1],
            provider="open-meteo",
            slots=slots,
            min_epoch_hour=min(keys) if keys else None,
            max_epoch_hour=max(keys) if keys else None,
        )
    return results


def _parse_nws_valid_time(valid_time: str) -> tuple[datetime, int]:
    start_str, dur_str = valid_time.split("/", 1)
    start_dt = _parse_iso_utc(start_str)
    m = ISO_DURATION_RE.match(dur_str)
    if not m:
        return start_dt, 1
    days = int(m.group(1) or 0)
    hours = int(m.group(2) or 0)
    mins = int(m.group(3) or 0)
    total_hours = max(1, int(round(days * 24 + hours + mins / 60.0)))
    return start_dt, total_hours


def _expand_nws_series(
    series_obj: dict[str, Any] | None,
    divide_by_hours: bool,
    converter,
) -> dict[int, float]:
    if not series_obj:
        return {}
    uom = str(series_obj.get("uom") or "")
    hourly_map: dict[int, float] = {}
    for item in series_obj.get("values") or []:
        raw_val = item.get("value")
        if raw_val is None:
            continue
        start_dt, span_hours = _parse_nws_valid_time(item["validTime"])
        converted = converter(float(raw_val), uom)
        if converted is None:
            continue
        per_hour = converted / span_hours if divide_by_hours else converted
        start_eh = int(start_dt.timestamp() // 3600)
        for offset in range(span_hours):
            hourly_map[start_eh + offset] = per_hour
    return hourly_map


def _fetch_nws_point(coord: tuple[float, float]) -> PointForecastSeries:
    lat, lon = coord
    headers = {
        "User-Agent": settings.WEATHER_USER_AGENT,
        "Accept": "application/geo+json",
    }
    point_cache_key = f"nws:gridurl:{lat:.2f},{lon:.2f}"
    grid_url = cache.get(point_cache_key)
    if not grid_url:
        p_resp = requests.get(
            f"https://api.weather.gov/points/{lat:.4f},{lon:.4f}",
            headers=headers,
            timeout=10,
        )
        p_resp.raise_for_status()
        grid_url = p_resp.json()["properties"]["forecastGridData"]
        cache.set(point_cache_key, grid_url, timeout=86400)

    grid_cache_key = f"nws:griddata:{grid_url}"
    grid_props = cache.get(grid_cache_key)
    if grid_props is None:
        g_resp = requests.get(grid_url, headers=headers, timeout=12)
        g_resp.raise_for_status()
        grid_props = g_resp.json()["properties"]
        cache.set(grid_cache_key, grid_props, timeout=900)

    winds = _expand_nws_series(grid_props.get("windSpeed"), False, _convert_wind_to_mph)
    qpf = _expand_nws_series(grid_props.get("quantitativePrecipitation"), True, _convert_precip_to_inch)
    snow_raw = _expand_nws_series(grid_props.get("snowfallAmount"), True, _convert_precip_to_inch)
    temps = _expand_nws_series(grid_props.get("temperature"), False, _convert_temp_to_f)

    all_hours = sorted(set(winds.keys()) | set(qpf.keys()) | set(snow_raw.keys()))
    slots: dict[int, HourlyWeatherPoint] = {}
    for eh in all_hours:
        dt = datetime.fromtimestamp(eh * 3600, tz=timezone.utc)
        snow_val = snow_raw.get(eh, 0.0) if eh in snow_raw else (0.0 if eh in qpf else None)
        qpf_val = qpf.get(eh)
        # NWS quantitativePrecipitation is total liquid equivalent; when snow falls, keep liquid rain separate
        rain_val = qpf_val
        if rain_val is not None and snow_val is not None and snow_val > 0.05 and (temps.get(eh, 40.0) <= 33.0):
            rain_val = 0.0
        slots[eh] = HourlyWeatherPoint(
            timestamp_utc=dt.isoformat().replace("+00:00", "Z"),
            wind_mph=round(winds[eh], 2) if eh in winds else None,
            rain_in_hr=round(rain_val, 3) if rain_val is not None else None,
            snow_in_hr=round(snow_val, 3) if snow_val is not None else None,
            temperature_f=round(temps[eh], 1) if eh in temps else None,
            provider="nws",
        )

    return PointForecastSeries(
        lat=lat,
        lon=lon,
        provider="nws",
        slots=slots,
        min_epoch_hour=min(all_hours) if all_hours else None,
        max_epoch_hour=max(all_hours) if all_hours else None,
    )


def _fetch_met_norway_point(coord: tuple[float, float]) -> PointForecastSeries:
    lat, lon = coord
    headers = {"User-Agent": settings.WEATHER_USER_AGENT}
    resp = requests.get(
        "https://api.met.no/weatherapi/locationforecast/2.0/compact",
        params={"lat": f"{lat:.4f}", "lon": f"{lon:.4f}"},
        headers=headers,
        timeout=12,
    )
    resp.raise_for_status()
    payload = resp.json()
    timeseries = payload.get("properties", {}).get("timeseries") or []

    slots: dict[int, HourlyWeatherPoint] = {}
    for entry in timeseries:
        dt = _parse_iso_utc(entry["time"])
        eh = _epoch_hour(dt)
        data = entry.get("data") or {}
        instant = (data.get("instant") or {}).get("details") or {}
        wind_ms = instant.get("wind_speed")
        temp_c = instant.get("air_temperature")
        wind_mph = _convert_wind_to_mph(wind_ms, "m/s")
        temp_f = _convert_temp_to_f(temp_c, "C")

        next1 = data.get("next_1_hours")
        next6 = data.get("next_6_hours")
        precip_in_hr: float | None = None
        symbol = ""
        span = 1
        if next1:
            precip_mm = (next1.get("details") or {}).get("precipitation_amount")
            symbol = str((next1.get("summary") or {}).get("symbol_code") or "")
            precip_in_hr = _convert_precip_to_inch(precip_mm, "mm")
            span = 1
        elif next6:
            precip_mm = (next6.get("details") or {}).get("precipitation_amount")
            symbol = str((next6.get("summary") or {}).get("symbol_code") or "")
            converted = _convert_precip_to_inch(precip_mm, "mm")
            precip_in_hr = converted / 6.0 if converted is not None else None
            span = 6

        is_snow = "snow" in symbol.lower()
        is_sleet = "sleet" in symbol.lower()
        rain_val = 0.0 if is_snow else (precip_in_hr * 0.5 if is_sleet and precip_in_hr is not None else precip_in_hr)
        # Standard 10:1 snow-to-liquid ratio when symbol indicates snow
        snow_val = (
            precip_in_hr * 10.0
            if is_snow and precip_in_hr is not None
            else (precip_in_hr * 5.0 if is_sleet and precip_in_hr is not None else (0.0 if precip_in_hr is not None else None))
        )

        for offset in range(span):
            slot_eh = eh + offset
            if slot_eh in slots and offset > 0:
                continue
            slot_dt = datetime.fromtimestamp(slot_eh * 3600, tz=timezone.utc)
            slots[slot_eh] = HourlyWeatherPoint(
                timestamp_utc=slot_dt.isoformat().replace("+00:00", "Z"),
                wind_mph=round(wind_mph, 2) if wind_mph is not None else None,
                rain_in_hr=round(rain_val, 3) if rain_val is not None else None,
                snow_in_hr=round(snow_val, 3) if snow_val is not None else None,
                temperature_f=round(temp_f, 1) if temp_f is not None else None,
                provider="met-norway",
                estimated_snow_from_liquid=is_snow or is_sleet,
            )

    keys = sorted(slots.keys())
    return PointForecastSeries(
        lat=lat,
        lon=lon,
        provider="met-norway",
        slots=slots,
        min_epoch_hour=min(keys) if keys else None,
        max_epoch_hour=max(keys) if keys else None,
    )


def _fetch_single_fallback(coord: tuple[float, float]) -> PointForecastSeries | None:
    if _is_us_coordinate(coord[0], coord[1]):
        try:
            return _fetch_nws_point(coord)
        except Exception as exc:
            logger.warning("NWS fallback failed for %s: %s", coord, exc)
    try:
        return _fetch_met_norway_point(coord)
    except Exception as exc:
        logger.warning("MET Norway fallback failed for %s: %s", coord, exc)
        return None


def fetch_forecasts_for_points(
    points: list[tuple[float, float]],
) -> tuple[dict[tuple[float, float], PointForecastSeries], list[str], set[str]]:
    """
    Fetch hourly forecast series for all unique quantized coordinates.
    Returns (forecast_map_by_quantized_coord, notes, providers_used).
    """
    unique_coords = sorted({_coord_key(lat, lon) for lat, lon in points})
    results: dict[tuple[float, float], PointForecastSeries] = {}
    missing: list[tuple[float, float]] = []
    notes: list[str] = []
    providers: set[str] = set()

    for coord in unique_coords:
        cache_key = f"weather:series:v1:{coord[0]:.2f},{coord[1]:.2f}"
        cached = cache.get(cache_key)
        if cached is not None:
            results[coord] = cached
            providers.add(cached.provider)
        else:
            missing.append(coord)

    # Try Open-Meteo in batches of 25
    open_meteo_failed: list[tuple[float, float]] = []
    for i in range(0, len(missing), 25):
        batch = missing[i : i + 25]
        try:
            batch_res = _fetch_open_meteo_batch(batch)
            for coord, series in batch_res.items():
                results[coord] = series
                providers.add(series.provider)
                cache.set(f"weather:series:v1:{coord[0]:.2f},{coord[1]:.2f}", series, timeout=900)
        except Exception as exc:
            logger.warning("Open-Meteo batch failed (%s); falling back for %d point(s).", exc, len(batch))
            open_meteo_failed.extend(batch)

    if open_meteo_failed:
        notes.append(
            "Open-Meteo was unavailable or rate-limited; retrieved real hourly forecasts from fallback meteorological providers (US NWS / MET Norway)."
        )
        with ThreadPoolExecutor(max_workers=10) as pool:
            future_map = {pool.submit(_fetch_single_fallback, c): c for c in open_meteo_failed}
            for fut in as_completed(future_map):
                coord = future_map[fut]
                series = fut.result()
                if series is not None:
                    results[coord] = series
                    providers.add(series.provider)
                    cache.set(f"weather:series:v1:{coord[0]:.2f},{coord[1]:.2f}", series, timeout=900)

    return results, notes, providers


def lookup_weather_at_time(
    forecast_map: dict[tuple[float, float], PointForecastSeries],
    lat: float,
    lon: float,
    target_iso: str,
) -> tuple[HourlyWeatherPoint | None, bool]:
    """
    Look up hourly weather for `(lat, lon)` at `target_iso`.
    Returns `(HourlyWeatherPoint | None, forecast_available)`.
    """
    series = forecast_map.get(_coord_key(lat, lon))
    if series is None or not series.slots or series.min_epoch_hour is None or series.max_epoch_hour is None:
        return None, False

    target_dt = _parse_iso_utc(target_iso)
    target_eh = _epoch_hour(target_dt)

    if target_eh < series.min_epoch_hour - 1 or target_eh > series.max_epoch_hour + 1:
        return None, False

    if target_eh in series.slots:
        return series.slots[target_eh], True

    # Nearest available slot within 3 hours (handles MET Norway 6-hour outer steps cleanly)
    best_eh = min(series.slots.keys(), key=lambda eh: abs(eh - target_eh))
    if abs(best_eh - target_eh) <= 3:
        return series.slots[best_eh], True

    return None, False
