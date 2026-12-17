"""REST API views for health, route planning, history, and weather lookup."""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from django.db import connection
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from risk_engine.classifier import evaluate_checkpoint_risk
from routing.geocoding import GeocodingError
from routing.service import RoutingError
from weather.service import fetch_forecasts_for_points, lookup_weather_at_time

from .models import RouteSearchRecord
from .orchestrator import plan_weather_aware_routes
from .serializers import RoutePlanRequestSerializer, WeatherForecastQuerySerializer

logger = logging.getLogger(__name__)


@api_view(["GET"])
def health_check(request):
    """Verify API and database health."""
    db_ok = True
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
    except Exception as exc:
        logger.error("Health check DB error: %s", exc)
        db_ok = False

    code = status.HTTP_200_OK if db_ok else status.HTTP_503_SERVICE_UNAVAILABLE
    return Response(
        {
            "status": "ok" if db_ok else "degraded",
            "database": "connected" if db_ok else "error",
            "service": "spotter-weather-aware-truck-routing",
            "timestamp_utc": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        },
        status=code,
    )


@api_view(["POST"])
def plan_routes(request):
    """Calculate up to 3 weather-aware truck routes with checkpoints, risk, and recommendation."""
    serializer = RoutePlanRequestSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(
            {"error": "Validation failed.", "details": serializer.errors},
            status=status.HTTP_400_BAD_REQUEST,
        )

    data = serializer.validated_data
    try:
        result = plan_weather_aware_routes(
            origin_query=data["origin"],
            destination_query=data["destination"],
            departure_utc=data["departure_time"],
            load_weight_lb=data["load_weight_lb"],
            checkpoint_spacing_miles=data["checkpoint_spacing_miles"],
        )
    except GeocodingError as exc:
        logger.warning("Geocoding error: %s", exc)
        return Response({"error": str(exc)}, status=status.HTTP_422_UNPROCESSABLE_ENTITY)
    except RoutingError as exc:
        logger.error("Routing error: %s", exc)
        return Response({"error": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
    except Exception as exc:
        logger.exception("Unexpected route planning error: %s", exc)
        return Response(
            {"error": "Failed to compute weather-aware routes. Please try again."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    rec_id = result["recommendation"]["recommended_route_id"]
    rec_name = ""
    for r in result["routes"]:
        if r["id"] == rec_id:
            rec_name = r["name"]
            break

    try:
        record = RouteSearchRecord.objects.create(
            origin_query=data["origin"],
            destination_query=data["destination"],
            origin_display=result["origin"]["display_name"],
            destination_display=result["destination"]["display_name"],
            departure_time=data["departure_time"],
            load_weight_lb=data["load_weight_lb"],
            checkpoint_spacing_miles=data["checkpoint_spacing_miles"],
            recommended_route_name=rec_name,
            all_routes_unsafe=result["recommendation"]["all_routes_unsafe"],
            route_count=len(result["routes"]),
            response_payload=result,
        )
        result["search_id"] = record.id
    except Exception as exc:
        logger.warning("Could not persist route search history: %s", exc)
        result["search_id"] = None

    return Response(result, status=status.HTTP_200_OK)


@api_view(["GET"])
def route_history(request):
    """Return the 8 most recent route planning searches."""
    records = RouteSearchRecord.objects.all()[:8]
    items = [
        {
            "id": rec.id,
            "origin_query": rec.origin_query,
            "destination_query": rec.destination_query,
            "origin_display": rec.origin_display,
            "destination_display": rec.destination_display,
            "departure_time": rec.departure_time.isoformat().replace("+00:00", "Z"),
            "load_weight_lb": rec.load_weight_lb,
            "checkpoint_spacing_miles": rec.checkpoint_spacing_miles,
            "recommended_route_name": rec.recommended_route_name,
            "all_routes_unsafe": rec.all_routes_unsafe,
            "route_count": rec.route_count,
            "created_at": rec.created_at.isoformat().replace("+00:00", "Z"),
        }
        for rec in records
    ]
    return Response({"history": items}, status=status.HTTP_200_OK)


@api_view(["GET"])
def route_detail(request, pk: int):
    """Return a previously computed route planning analysis by ID."""
    try:
        rec = RouteSearchRecord.objects.get(pk=pk)
    except RouteSearchRecord.DoesNotExist:
        return Response({"error": "Route search not found."}, status=status.HTTP_404_NOT_FOUND)

    payload = dict(rec.response_payload)
    payload["search_id"] = rec.id
    return Response(payload, status=status.HTTP_200_OK)


@api_view(["GET"])
def weather_forecast(request):
    """Return hourly weather & truck-load risk classification for a coordinate."""
    serializer = WeatherForecastQuerySerializer(data=request.query_params)
    if not serializer.is_valid():
        return Response(
            {"error": "Invalid coordinates or load weight.", "details": serializer.errors},
            status=status.HTTP_400_BAD_REQUEST,
        )

    lat = serializer.validated_data["lat"]
    lon = serializer.validated_data["lon"]
    load_weight_lb = serializer.validated_data["load_weight_lb"]

    forecast_map, notes, providers = fetch_forecasts_for_points([(lat, lon)])
    now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    pt, available = lookup_weather_at_time(forecast_map, lat, lon, now_iso)
    risk = evaluate_checkpoint_risk(
        wind_mph=pt.wind_mph if pt else None,
        rain_in_hr=pt.rain_in_hr if pt else None,
        snow_in_hr=pt.snow_in_hr if pt else None,
        load_weight_lb=load_weight_lb,
        forecast_available=available,
    )

    return Response(
        {
            "lat": lat,
            "lon": lon,
            "load_weight_lb": load_weight_lb,
            "providers": sorted(providers),
            "notes": notes,
            "current": {
                "forecast_available": available,
                "timestamp_utc": pt.timestamp_utc if pt else None,
                "wind_mph": pt.wind_mph if pt else None,
                "rain_in_hr": pt.rain_in_hr if pt else None,
                "snow_in_hr": pt.snow_in_hr if pt else None,
                "temperature_f": pt.temperature_f if pt else None,
                "risk_level": risk.overall_risk.value,
                "explanation": risk.explanation,
            },
        },
        status=status.HTTP_200_OK,
    )
