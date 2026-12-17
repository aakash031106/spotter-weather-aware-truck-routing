# System Architecture

## High-Level Flow

```mermaid
flowchart LR
    U[Dispatcher / Driver UI] -->|POST /api/routes/plan/| API[Django REST API]
    API --> GEO[Geocoding Service\nPhoton -> Nominatim]
    GEO --> RT[Routing Service\nOSRM + Via-Waypoint Fallback]
    RT --> CP[Checkpoint & ETA Engine\n10 / 25 / 50 mi Interpolation]
    CP --> WX[Weather Pipeline\nOpen-Meteo -> NWS -> MET Norway]
    WX --> RE[Risk Engine\nThresholds + Load Overrides]
    RE --> AGG[Segment Aggregation\nVoronoi Mile Partition]
    AGG --> REC[Recommendation Engine\nStrict Lexicographic Ranker]
    WX --> HM[0-48h Heatmap Timeline Builder]
    REC --> DB[(SQLite / PostgreSQL\nRouteSearchRecord)]
    HM --> API
```

## Backend Module Responsibilities

- **`routing/geocoding.py`**: Resolves place names or direct `"lat, lon"` strings via Photon with automatic Nominatim fallback and 24-hour cache.
- **`routing/service.py`**: Requests up to 3 routes from OSRM (`alternatives=3&steps=true&geometries=geojson&overview=full`). If fewer than 3 distinct corridors exist in OSRM's default response, generates perpendicular highway via-waypoints (`±14%`, `±25%` of corridor length) and verifies distinctness via lateral separation and distance ratio.
- **`routing/checkpoints.py`**: Walks step-level geometries (`legs[].steps[]`) to build a cumulative `(distance_miles, duration_seconds)` profile, linearly interpolating coordinates and exact cumulative travel times at `0, spacing, 2*spacing, ..., total_distance`.
- **`weather/service.py`**: Quantizes checkpoint coordinates to `0.04°` (~2.8 mi) and fetches batched 16-day hourly forecasts from Open-Meteo. On rate limits or errors, automatically falls back in parallel to US NWS (`/points` → `forecastGridData`) for US coordinates and MET Norway (`locationforecast/2.0`) globally.
- **`risk_engine/classifier.py` & `aggregation.py`**: Applies exact Spotter AI thresholds and load overrides, ensures missing metrics become `UNKNOWN` (and `NO_TRAVEL` is never downgraded), and attributes route mileage via Voronoi midpoints.
- **`recommendations/ranker.py`**: Evaluates strict lexicographic tuple `(unsafe_flag, no_travel_segments, no_travel_miles, severe_miles, high_risk_miles, avg_risk_score, duration_minutes, unknown_miles)` and generates human-readable explanations.

## Frontend Component Architecture

- **`RoutePlannerForm`**: Validated form (`react-hook-form`) with origin, destination, date, time, load weight, 10/25/50-mile selector, presets, and recent search history.
- **`RecommendationBanner`**: Highlights the winning safe route or displays a `DISPATCH HOLD` alert when all corridors have `NO TRAVEL` segments.
- **`RouteComparisonCards`**: Interactive 3-card comparison synced with the map and checkpoint log.
- **`RouteWeatherMap`**: Leaflet map + custom high-DPI `CorridorHeatmapLayer` canvas overlay + interactive 0–48h forecast slider with play/pause and live peak corridor readouts.
- **`CheckpointTable`**: Full ETA/weather/risk breakdown table with corridor risk distribution bar and elevated-risk filter.
