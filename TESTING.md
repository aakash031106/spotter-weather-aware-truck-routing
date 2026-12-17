# Testing Guide

## Backend Test Suite (`pytest`)

Location: `backend/tests/`

1. **`test_risk_engine.py`** (43 parameterized & unit tests):
   - Every Wind boundary: `0.0, 24.99, 25.0, 34.99, 35.0, 44.99, 45.0, 54.99, 55.0, 75.0, None`
   - Every Rain boundary: `0.0, 0.099, 0.10, 0.249, 0.25, 0.499, 0.50, 1.00, 1.001, None`
   - Every Snow boundary: `0.0, 0.499, 0.5, 0.999, 1.0, 1.999, 2.0, 3.0, 3.001, None`
   - Every Load override boundary: `30,000` vs `30,001` lb at `45–54.99 mph`; `40,000` vs `40,001` lb at `35–44.99 mph`; `>=55 mph` at `0 lb` and `80,000 lb`
   - Combined hazard precedence (`NO TRAVEL` never downgraded)
   - Missing weather data (`UNKNOWN`, never `LOW`)
   - Voronoi corridor mileage conservation (`sum(spans) == total_distance_miles`)
2. **`test_checkpoints_and_eta.py`** (7 tests):
   - Spacing `10`, `25`, `50` miles + origin & destination inclusion
   - Non-uniform step-duration interpolation (verifies checkpoint ETAs track step speeds rather than naive uniform division)
   - Forecast horizon bounds check (`forecast_available=False` outside window)
   - Corridor highway name deduplication & route geometry validation/distinctness checks
3. **`test_recommendations.py`** (6 tests):
   - Lexicographic priority rules 1, 2, 3, and 4 tested independently
   - `NO TRAVEL` safety gate preventing faster unsafe route from winning
   - All-routes-unsafe behavior (`recommended_route_id=None`, `all_routes_unsafe=True`)
4. **`test_api_integration.py`** (3 tests):
   - `/api/health/` database connectivity
   - `/api/routes/plan/` request validation
   - End-to-end route planning with 2-route OSRM + via-waypoint 3rd route fallback, batched weather, 49 heatmap frames (`0..48h`), DB persistence, `/api/routes/history/`, and `/api/routes/<id>/`

Run backend tests:
```bash
cd backend
.venv/Scripts/python.exe -m pytest
```

## Frontend Test Suite (`vitest`, `eslint`, `tsc`)

Location: `frontend/src/test/App.test.tsx`

- Route form validation.
- Selection across all three route cards updates the correct details, load warnings, and map viewport without a new planning request.
- OSM tile URL configuration, route recommendation summary, and route-specific weather checkpoint rendering.
- Route comparison cards (`Via-Waypoint` badge, forecast coverage).
- 0–48h forecast slider interaction and `Wind`/`Rain`/`Snow` heatmap layer switcher.
- Checkpoint detail rendering (wind, rain, snow, temperature, risk mileage, load warnings), loading skeleton, and `ESTIMATED` snowfall / provisional incomplete-forecast indicators.
- API error handling state.

Run frontend checks:
```bash
cd frontend
npm test
npm run lint
npm run build
```
