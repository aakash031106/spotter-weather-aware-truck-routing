"""Database models for persisted route searches."""

from __future__ import annotations

from django.db import models


class RouteSearchRecord(models.Model):
    origin_query = models.CharField(max_length=255)
    destination_query = models.CharField(max_length=255)
    origin_display = models.CharField(max_length=255)
    destination_display = models.CharField(max_length=255)
    departure_time = models.DateTimeField()
    load_weight_lb = models.FloatField()
    checkpoint_spacing_miles = models.PositiveSmallIntegerField()
    recommended_route_name = models.CharField(max_length=255, blank=True, default="")
    all_routes_unsafe = models.BooleanField(default=False)
    route_count = models.PositiveSmallIntegerField(default=0)
    response_payload = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.origin_display} -> {self.destination_display} ({self.created_at:%Y-%m-%d %H:%M})"
