"""DRF serializers and request validation."""

from __future__ import annotations

from datetime import timezone

from rest_framework import serializers


class RoutePlanRequestSerializer(serializers.Serializer):
    origin = serializers.CharField(max_length=255, trim_whitespace=True)
    destination = serializers.CharField(max_length=255, trim_whitespace=True)
    departure_time = serializers.DateTimeField()
    load_weight_lb = serializers.FloatField(min_value=0.0, max_value=200000.0)
    checkpoint_spacing_miles = serializers.ChoiceField(choices=[10, 25, 50], default=25)

    def validate_origin(self, value: str) -> str:
        if len(value.strip()) < 2:
            raise serializers.ValidationError("Origin must be at least 2 characters.")
        return value.strip()

    def validate_destination(self, value: str) -> str:
        if len(value.strip()) < 2:
            raise serializers.ValidationError("Destination must be at least 2 characters.")
        return value.strip()

    def validate_departure_time(self, value):
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)

    def validate(self, attrs):
        if attrs["origin"].lower() == attrs["destination"].lower():
            raise serializers.ValidationError(
                {"destination": "Destination must be different from origin."}
            )
        return attrs


class WeatherForecastQuerySerializer(serializers.Serializer):
    lat = serializers.FloatField(min_value=-90.0, max_value=90.0)
    lon = serializers.FloatField(min_value=-180.0, max_value=180.0)
    load_weight_lb = serializers.FloatField(min_value=0.0, max_value=200000.0, default=35000.0)
