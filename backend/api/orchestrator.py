"""End-to-end route planning, weather enrichment, risk evaluation, and heatmap orchestration."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from recommendations.ranker import rank_and_recommend_routes
from risk_engine.aggregation import aggregate_route_risk
from risk_engine.classifier import RiskLevel, evaluate_checkpoint_risk
from routing.checkpoints import generate_route_checkpoints
from routing.geocoding import GeocodingError, geocode_place
from routing.service import RoutingError, fetch_three_routes
from weather.service import (
    PointForecastSeries,
    fetch_forecasts_for_points,
    lookup_weather_at_time,
)

INTENSITY_BY_RISK: dict[RiskLevel, float] = {
    RiskLevel.LOW: 0.18,
    RiskLevel.MODERATE: 0.45,
    RiskLevel.HIGH: 0.70,
    RiskLevel.SEVERE: 0.88,
    RiskLevel.NO_TRAVEL: 1.0,
    RiskLevel.UNKNOWN: 0.25,
}


def _build_heatmap_timeline(
    routes_data: list[dict[str, Any]],
    forecast_map: dict[tuple[float, float], PointForecastSeries],
    departure_utc: datetime,
    load_weight_lb: float,
) -> dict[str, Any]:
    """
    Build a 0..48h hourly timeline along all route corridors using actual forecast data.
    Each hour frame includes per-point risk intensity and raw metrics so the UI slider
    renders dynamic weather evolution with zero extra network calls.
    """
    base_hour = departure_utc.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)

    # Deduplicate corridor checkpoints across routes while keeping route association
    unique_points: dict[tuple[float, float], dict[str, Any]] = {}
    for route in routes_data:
        r_id = route["id"]
        for cp in route["checkpoints"]:
            key = (round(cp["lat"], 3), round(cp["lon"], 3))
            if key not in unique_points:
                unique_points[key] = {
                    "lat": cp["lat"],
                    "lon": cp["lon"],
                    "route_ids": [r_id],
                }
            elif r_id not in unique_points[key]["route_ids"]:
                unique_points[key]["route_ids"].append(r_id)

    point_list = list(unique_points.values())
    # Cap spatial density to ~90 points for fast 48h rendering
    if len(point_list) > 90:
        step = len(point_list) / 90.0
        point_list = [point_list[int(i * step)] for i in range(90)]

    frames: list[dict[str, Any]] = []
    for hour_offset in range(0, 49):
        frame_dt = base_hour + timedelta(hours=hour_offset)
        frame_iso = frame_dt.isoformat().replace("+00:00", "Z")
        frame_points: list[dict[str, Any]] = []
        available_count = 0
        max_risk = RiskLevel.LOW

        for pt in point_list:
            weather_pt, available = lookup_weather_at_time(
                forecast_map, pt["lat"], pt["lon"], frame_iso
            )
            risk_res = evaluate_checkpoint_risk(
                wind_mph=weather_pt.wind_mph if weather_pt else None,
                rain_in_hr=weather_pt.rain_in_hr if weather_pt else None,
                snow_in_hr=weather_pt.snow_in_hr if weather_pt else None,
                load_weight_lb=load_weight_lb,
                forecast_available=available,
            )
            if available:
                available_count += 1
            if risk_res.overall_risk == RiskLevel.NO_TRAVEL:
                max_risk = RiskLevel.NO_TRAVEL
            elif risk_res.overall_risk == RiskLevel.SEVERE and max_risk != RiskLevel.NO_TRAVEL:
                max_risk = RiskLevel.SEVERE
            elif risk_res.overall_risk == RiskLevel.HIGH and max_risk not in (
                RiskLevel.NO_TRAVEL,
                RiskLevel.SEVERE,
            ):
                max_risk = RiskLevel.HIGH
            elif risk_res.overall_risk == RiskLevel.MODERATE and max_risk == RiskLevel.LOW:
                max_risk = RiskLevel.MODERATE

            # Continuous intensity combining risk tier + physical severity
            intensity = INTENSITY_BY_RISK[risk_res.overall_risk]
            if weather_pt is not None and available:
                wind_norm = min(1.0, (weather_pt.wind_mph or 0.0) / 60.0)
                rain_norm = min(1.0, (weather_pt.rain_in_hr or 0.0) / 1.1)
                snow_norm = min(1.0, (weather_pt.snow_in_hr or 0.0) / 3.2)
                physical = max(wind_norm, rain_norm, snow_norm)
                intensity = round(max(intensity, min(1.0, physical * 0.95)), 3)

            frame_points.append(
                {
                    "lat": pt["lat"],
                    "lon": pt["lon"],
                    "route_ids": pt["route_ids"],
                    "risk_level": risk_res.overall_risk.value,
                    "intensity": intensity,
                    "wind_mph": weather_pt.wind_mph if weather_pt else None,
                    "rain_in_hr": weather_pt.rain_in_hr if weather_pt else None,
                    "snow_in_hr": weather_pt.snow_in_hr if weather_pt else None,
                    "temperature_f": weather_pt.temperature_f if weather_pt else None,
                    "forecast_available": available,
                }
            )

        frames.append(
            {
                "hour_offset": hour_offset,
                "timestamp_utc": frame_iso,
                "available_points": available_count,
                "total_points": len(point_list),
                "peak_risk": max_risk.value if available_count > 0 else RiskLevel.UNKNOWN.value,
                "points": frame_points,
            }
        )

    return {
        "base_time_utc": base_hour.isoformat().replace("+00:00", "Z"),
        "max_hours": 48,
        "frames": frames,
    }


def plan_weather_aware_routes(
    origin_query: str,
    destination_query: str,
    departure_utc: datetime,
    load_weight_lb: float,
    checkpoint_spacing_miles: int,
) -> dict[str, Any]:
    """Execute full geocoding, routing, checkpointing, weather lookup, risk scoring, and ranking."""
    origin = geocode_place(origin_query)
    destination = geocode_place(destination_query)

    normalized_routes, routing_notes = fetch_three_routes(origin, destination)

    # Generate checkpoints for all routes first so we can batch all weather lookups
    staged_routes: list[dict[str, Any]] = []
    all_coords: list[tuple[float, float]] = []
    for nr in normalized_routes:
        checkpoints, total_miles, total_minutes = generate_route_checkpoints(
            nr.raw_route, checkpoint_spacing_miles, departure_utc
        )
        for cp in checkpoints:
            all_coords.append((cp.lat, cp.lon))
        staged_routes.append(
            {
                "normalized": nr,
                "checkpoints": checkpoints,
                "total_miles": total_miles,
                "total_minutes": total_minutes,
            }
        )

    forecast_map, weather_notes, providers_used = fetch_forecasts_for_points(all_coords)

    evaluated_routes: list[dict[str, Any]] = []
    for item in staged_routes:
        nr = item["normalized"]
        cp_dicts: list[dict[str, Any]] = []
        for cp in item["checkpoints"]:
            weather_pt, available = lookup_weather_at_time(
                forecast_map, cp.lat, cp.lon, cp.eta_iso
            )
            risk_res = evaluate_checkpoint_risk(
                wind_mph=weather_pt.wind_mph if weather_pt else None,
                rain_in_hr=weather_pt.rain_in_hr if weather_pt else None,
                snow_in_hr=weather_pt.snow_in_hr if weather_pt else None,
                load_weight_lb=load_weight_lb,
                forecast_available=available,
            )
            explanation = risk_res.explanation
            if weather_pt and weather_pt.estimated_snow_from_liquid:
                explanation = (
                    f"{explanation} [ESTIMATED snowfall: derived via 10:1 snow-to-liquid ratio from {weather_pt.provider}.]"
                )
            cp_dicts.append(
                {
                    "index": cp.index,
                    "distance_miles": cp.distance_miles,
                    "lat": cp.lat,
                    "lon": cp.lon,
                    "cumulative_duration_seconds": cp.cumulative_duration_seconds,
                    "eta_iso": cp.eta_iso,
                    "is_origin": cp.is_origin,
                    "is_destination": cp.is_destination,
                    "weather": {
                        "wind_mph": weather_pt.wind_mph if weather_pt else None,
                        "rain_in_hr": weather_pt.rain_in_hr if weather_pt else None,
                        "snow_in_hr": weather_pt.snow_in_hr if weather_pt else None,
                        "temperature_f": weather_pt.temperature_f if weather_pt else None,
                        "forecast_timestamp": weather_pt.timestamp_utc if weather_pt else None,
                        "provider": weather_pt.provider if weather_pt else None,
                        "forecast_available": available,
                        "estimated_snow_from_liquid": (
                            weather_pt.estimated_snow_from_liquid if weather_pt else False
                        ),
                    },
                    "risk_level": risk_res.overall_risk.value,
                    "wind_risk": risk_res.effective_wind_risk.value,
                    "base_wind_risk": risk_res.wind_risk.value,
                    "rain_risk": risk_res.rain_risk.value,
                    "snow_risk": risk_res.snow_risk.value,
                    "load_override_applied": risk_res.load_override_applied,
                    "load_override_reason": risk_res.load_override_reason,
                    "has_missing_data": risk_res.has_missing_data,
                    "risk_explanation": explanation,
                    "risk_score": risk_res.risk_score,
                }
            )

        summary = aggregate_route_risk(cp_dicts, item["total_miles"])
        eta_arrival = cp_dicts[-1]["eta_iso"] if cp_dicts else departure_utc.isoformat().replace("+00:00", "Z")
        evaluated_routes.append(
            {
                "id": nr.id,
                "name": nr.name,
                "corridor_summary": nr.corridor_summary,
                "routing_provider": nr.provider,
                "alternative_strategy": nr.alternative_strategy,
                "distance_miles": item["total_miles"],
                "duration_minutes": item["total_minutes"],
                "eta_arrival_utc": eta_arrival,
                "geometry": nr.geometry_latlon,
                "checkpoints": cp_dicts,
                "risk_summary": {
                    "total_distance_miles": summary.total_distance_miles,
                    "severe_miles": summary.severe_miles,
                    "high_risk_miles": summary.high_risk_miles,
                    "moderate_risk_miles": summary.moderate_risk_miles,
                    "low_risk_miles": summary.low_risk_miles,
                    "no_travel_miles": summary.no_travel_miles,
                    "unknown_miles": summary.unknown_miles,
                    "no_travel_segments": summary.no_travel_segments,
                    "severe_checkpoints": summary.severe_checkpoints,
                    "high_checkpoints": summary.high_checkpoints,
                    "moderate_checkpoints": summary.moderate_checkpoints,
                    "low_checkpoints": summary.low_checkpoints,
                    "unknown_checkpoints": summary.unknown_checkpoints,
                    "affected_checkpoints": summary.affected_checkpoints,
                    "average_risk_score": summary.average_risk_score,
                    "assessed_coverage_pct": summary.assessed_coverage_pct,
                    "is_safe": summary.is_safe,
                    "has_incomplete_forecast": summary.has_incomplete_forecast,
                    "safety_status": summary.safety_status,
                },
            }
        )

    rec = rank_and_recommend_routes(evaluated_routes)
    for route in evaluated_routes:
        ann = rec.route_annotations[route["id"]]
        route["rank"] = ann["rank"]
        route["is_recommended"] = ann["is_recommended"]
        route["recommendation_reason"] = ann["recommendation_reason"]

    # Sort routes in recommended priority order for consistent presentation
    order_index = {rid: idx for idx, rid in enumerate(rec.ranked_route_ids)}
    evaluated_routes.sort(key=lambda r: order_index.get(r["id"], 99))

    heatmap_timeline = _build_heatmap_timeline(
        evaluated_routes, forecast_map, departure_utc, load_weight_lb
    )

    system_notes = routing_notes + weather_notes
    if any(r["risk_summary"]["has_incomplete_forecast"] for r in evaluated_routes):
        system_notes.append(
            "One or more checkpoints fall outside the available weather forecast window and are classified as UNKNOWN (routes with incomplete coverage are marked provisional)."
        )
    if any(
        cp["weather"].get("estimated_snow_from_liquid")
        for r in evaluated_routes
        for cp in r["checkpoints"]
    ):
        system_notes.append(
            "Some snowfall values were estimated via a 10:1 snow-to-liquid ratio from MET Norway precipitation data and are labeled ESTIMATED."
        )

    return {
        "request": {
            "origin_query": origin_query,
            "destination_query": destination_query,
            "departure_time_utc": departure_utc.isoformat().replace("+00:00", "Z"),
            "load_weight_lb": load_weight_lb,
            "checkpoint_spacing_miles": checkpoint_spacing_miles,
        },
        "origin": {
            "query": origin.query,
            "display_name": origin.display_name,
            "lat": origin.lat,
            "lon": origin.lon,
            "provider": origin.provider,
        },
        "destination": {
            "query": destination.query,
            "display_name": destination.display_name,
            "lat": destination.lat,
            "lon": destination.lon,
            "provider": destination.provider,
        },
        "recommendation": {
            "recommended_route_id": rec.recommended_route_id,
            "all_routes_unsafe": rec.all_routes_unsafe,
            "headline": rec.summary_headline,
            "reason": rec.summary_reason,
            "ranked_route_ids": rec.ranked_route_ids,
        },
        "routes": evaluated_routes,
        "heatmap_timeline": heatmap_timeline,
        "metadata": {
            "weather_providers": sorted(providers_used),
            "routing_provider": "osrm",
            "notes": system_notes,
            "generated_at_utc": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        },
    }
