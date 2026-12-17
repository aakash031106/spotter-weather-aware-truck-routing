# API Documentation

Base URL (local): `http://localhost:8000/api`

## 1. Health Check

- **Endpoint**: `GET /api/health/`
- **Response (`200 OK`)**:
```json
{
  "status": "ok",
  "database": "connected",
  "service": "spotter-weather-aware-truck-routing",
  "timestamp_utc": "2026-12-17T12:00:00Z"
}
```

## 2. Plan Weather-Aware Routes

- **Endpoint**: `POST /api/routes/plan/`
- **Request Body**:
```json
{
  "origin": "Chicago, IL",
  "destination": "Detroit, MI",
  "departure_time": "2026-12-17T15:00:00Z",
  "load_weight_lb": 42000,
  "checkpoint_spacing_miles": 25
}
```
- **Validation Rules**:
  - `origin`, `destination`: non-empty strings (min 2 chars), must not be identical.
  - `departure_time`: ISO-8601 datetime.
  - `load_weight_lb`: number between `0` and `200000`.
  - `checkpoint_spacing_miles`: `10`, `25`, or `50`.
- **Error Responses**:
  - `400 Bad Request`: Field validation error.
  - `422 Unprocessable Entity`: Origin or destination could not be geocoded.
  - `502 Bad Gateway`: Routing provider unavailable.
- **Success Response (`200 OK`)**:
  - `search_id`: Persisted DB record ID.
  - `origin`, `destination`: Resolved coordinates & display names.
  - `recommendation`: `{ recommended_route_id, all_routes_unsafe, headline, reason, ranked_route_ids }`.
  - `routes[]`: Up to 3 evaluated routes with `geometry` (`[lat, lon][]`), `alternative_strategy` (`osrm_direct` or `osrm_via_waypoint`), `distance_miles`, `duration_minutes`, `eta_arrival_utc`, `risk_summary`, `checkpoints[]`, `rank`, `is_recommended`, `recommendation_reason`.
  - `heatmap_timeline`: `{ base_time_utc, max_hours: 48, frames: [{ hour_offset, timestamp_utc, available_points, total_points, peak_risk, points[] }] }`.
  - `metadata`: `{ weather_providers, routing_provider, notes, generated_at_utc }`.

## 3. Recent Route Searches

- **Endpoint**: `GET /api/routes/history/`
- **Response (`200 OK`)**: `{ "history": [ ...up to 8 most recent searches... ] }`

## 4. Saved Route Search Detail

- **Endpoint**: `GET /api/routes/<id>/`
- **Response (`200 OK`)**: Full route-plan payload for stored search `<id>`, or `404 Not Found`.

## 5. Point Weather Forecast

- **Endpoint**: `GET /api/weather/forecast/?lat=41.8781&lon=-87.6298&load_weight_lb=42000`
- **Response (`200 OK`)**: Current hour weather metrics, load-adjusted risk level, and explanation.
