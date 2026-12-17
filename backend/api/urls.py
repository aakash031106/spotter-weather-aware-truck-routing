"""API URL routing."""

from django.urls import path

from . import views

urlpatterns = [
    path("health/", views.health_check, name="api-health"),
    path("routes/plan/", views.plan_routes, name="api-routes-plan"),
    path("routes/history/", views.route_history, name="api-routes-history"),
    path("routes/<int:pk>/", views.route_detail, name="api-route-detail"),
    path("weather/forecast/", views.weather_forecast, name="api-weather-forecast"),
]
