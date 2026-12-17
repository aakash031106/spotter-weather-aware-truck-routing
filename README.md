# Spotter AI — Weather-Aware Truck Routing

A full-stack React + TypeScript + Django REST application that helps freight dispatchers and truck drivers select the safest highway corridor based on forecasted weather at checkpoint ETAs, truck load weight, and travel duration.

---

## 1. Project Overview

Long-haul trucking safety depends not only on current weather at the origin, but on the **forecasted conditions at each mile marker when the truck actually arrives**. **Spotter AI Weather-Aware Truck Routing** evaluates up to 3 distinct driving routes between any origin and destination, samples weather along the exact route geometry at 10, 25, or 50-mile intervals using step-accurate ETAs, applies Spotter AI's wind/rain/snow and load-weight risk rules, and recommends the safest corridor using strict lexicographic priority.

---

## 2. Features

- **Up to 3 Distinct Driving Corridors**: Queries OSRM for alternative highway routes, with an automatic real road-network via-waypoint fallback when fewer than 3 direct alternatives are returned.
- **Selectable Checkpoint Sampling (10 / 25 / 50 miles)**: Interpolates coordinates and step-level cumulative durations along each route geometry, including origin and destination checkpoints.
- **ETA-Synchronized Weather Retrieval**: Looks up hourly forecasts matching each checkpoint's projected UTC arrival time (never reusing departure-time weather across the entire trip).
- **Resilient Multi-Provider Weather Pipeline**: Batched **Open-Meteo** forecasts (primary) with automatic fallback to **US National Weather Service (`api.weather.gov`)** and **MET Norway (`api.met.no`)**, plus explicit `UNKNOWN` classification when forecasts are unavailable.
- **Spotter AI Risk & Load Override Engine**: Evaluates wind, rain, snow, and truck load thresholds (>30,000 lb and >40,000 lb escalations) with full per-checkpoint explanations.
- **Lexicographic Route Recommendation**: Ranks routes strictly by (1) fewest `SEVERE` miles, (2) fewest `HIGH` miles, (3) lowest average risk score, (4) shortest travel time—while gating out `NO TRAVEL` corridors.
- **Interactive Corridor Map & 0–48h Weather Heatmap**: Leaflet map with keyless OpenStreetMap tiles (CARTO Voyager fallback), complete selectable route geometry, risk checkpoint pins, popups, and a high-DPI Canvas heatmap (Overall Risk, Wind, Rain, Snow) driven by a 0–48 hour forecast slider.
- **Route-Specific Details**: Selecting a route immediately highlights and fits its full path, then switches the ETA/checkpoint weather, risk mileage, load warnings, and ranking explanation without rerunning analysis.
- **Weather-Data & Route Provenance Transparency**: Displays per-route forecast coverage (%), unknown-weather mileage, `Provisional` warnings when coverage is incomplete, `Via-Waypoint` corridor strategy badges, and `ESTIMATED` tags for 10:1 snow-to-liquid MET Norway fallback values.
- **Recent Dispatch History**: Persists route analyses in SQLite (local) or PostgreSQL (production) for one-click recall.

---

## 3. Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 18, TypeScript, Vite, Tailwind CSS, TanStack React Query, React Hook Form, Leaflet, Lucide Icons |
| **Backend** | Python 3.11, Django 5.2, Django REST Framework, WhiteNoise, Gunicorn, `requests` |
| **Database** | SQLite (local development), PostgreSQL via `dj-database-url` + `psycopg` (production) |
| **APIs** | Photon / Nominatim (Geocoding), OSRM (Routing), Open-Meteo / US NWS / MET Norway (Weather), OpenStreetMap / CARTO (map tiles) |
| **Testing** | `pytest` + `pytest-django` (59 backend tests), Vitest + Testing Library (6 frontend tests) + ESLint + TypeScript |

---

## 4. Architecture

```text
React + TypeScript (Vite)
  ├── Route Planner Form (React Hook Form)
  ├── Route Comparison Cards
  ├── Interactive Leaflet Map + Canvas Heatmap (0–48h Slider)
  └── Checkpoint Weather & ETA Table
           │  HTTPS / JSON (React Query)
           ▼
Django + DRF Backend
  ├── routing/geocoding.py       (Photon -> Nominatim fallback + cache)
  ├── routing/service.py         (OSRM alternatives=3 + real via-waypoint fallback)
  ├── routing/checkpoints.py     (10/25/50 mi interpolation + step-level ETA)
  ├── weather/service.py         (Open-Meteo batch -> US NWS -> MET Norway)
  ├── risk_engine/classifier.py  (Wind/Rain/Snow + Load overrides + UNKNOWN)
  ├── risk_engine/aggregation.py (Voronoi segment mileage & weighted risk score)
  ├── recommendations/ranker.py  (Strict lexicographic priority + NO TRAVEL gate)
  └── api/                       (REST endpoints + RouteSearchRecord persistence)
```

See [ARCHITECTURE.md](./ARCHITECTURE.md) for detailed component diagrams and data flow.

---

## 5. Live Deployment, Repository & Walkthrough

- **Live Web App**: https://spotter-routing-web-ff77.onrender.com
- **Live Backend API**: https://spotter-routing-api-n3bz.onrender.com/api/health/
- **GitHub Repository**: https://github.com/aakash031106/spotter-weather-aware-truck-routing
- **Loom Walkthrough Script**: [LOOM_WALKTHROUGH.md](./LOOM_WALKTHROUGH.md)

Live interactive views include:
  - Dispatch Route & Load Parameter Sidebar + Recent Searches
  - Top Recommendation / NO TRAVEL Hold Banner
  - 3-Column Route Comparison Cards
  - Interactive Leaflet Corridor Map with 0–48h Weather Heatmap Slider
  - Route-specific weather checkpoints, mileage risk distribution, and load warnings

---

## 6. API Providers

| Capability | Primary Provider | Automatic Fallback | API Key Required? |
| --- | --- | --- | --- |
| **Geocoding** | Photon (`photon.komoot.io`) | Nominatim (`nominatim.openstreetmap.org`) | No |
| **Routing** | OSRM (`router.project-osrm.org`) | OSRM perpendicular via-waypoint corridors | No |
| **Weather** | Open-Meteo (`api.open-meteo.com`) | US NWS (`api.weather.gov`) & MET Norway (`api.met.no`) | No (optional `OPEN_METEO_API_KEY`) |
| **Map tiles** | OpenStreetMap standard tiles | CARTO Voyager tiles | No |

Map attribution is displayed in Leaflet. The frontend contains no map-provider secret or API key. Tile requests should remain within each provider's published usage policy.

---

## 7. Environment Variables

Copy `.env.example` to `.env` (or configure in your hosting dashboard):

| Variable | Description | Default |
| --- | --- | --- |
| `DJANGO_SECRET_KEY` | Django cryptographic secret key | Dev fallback (set strong key in prod) |
| `DJANGO_DEBUG` | Enable debug mode (`True`/`False`) | `True` |
| `DJANGO_ALLOWED_HOSTS` | Comma-separated allowed hostnames | `localhost,127.0.0.1` |
| `CORS_ALLOWED_ORIGINS` | Comma-separated frontend origins | `http://localhost:5173,http://127.0.0.1:5173` |
| `DATABASE_URL` | PostgreSQL connection URI (empty uses SQLite) | `""` |
| `OSRM_BASE_URL` | OSRM routing endpoint | `https://router.project-osrm.org` |
| `OPEN_METEO_BASE_URL` | Open-Meteo API base URL | `https://api.open-meteo.com/v1` |
| `OPEN_METEO_API_KEY` | Optional commercial Open-Meteo key | `""` |
| `WEATHER_USER_AGENT` | Descriptive User-Agent required by NWS / MET Norway | `SpotterWeatherRouting/1.0 (...)` |
| `VITE_API_BASE_URL` | Backend API base URL consumed by Vite frontend | `http://localhost:8000/api` |

---

## 8–11. Local Installation, Database & Startup

### Backend Setup

```bash
cd backend
uv venv --python 3.11 .venv
uv pip install -r requirements.txt --python .venv/Scripts/python.exe
.venv/Scripts/python.exe manage.py migrate
.venv/Scripts/python.exe manage.py runserver 8000
```

*(On macOS/Linux, activate `.venv/bin/activate` and run `python manage.py ...`)*

### Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## 12. Testing Instructions

```bash
# Backend unit & integration tests (59 tests)
cd backend
.venv/Scripts/python.exe -m pytest

# Frontend unit/UI tests, linting, and production build
cd frontend
npm test
npm run lint
npm run build
```

See [TESTING.md](./TESTING.md) for the complete test matrix.

---

## 13. Deployment Instructions

A complete Render Blueprint (`render.yaml`) is included for deploying the Django + PostgreSQL backend and Vite React static frontend. See [DEPLOYMENT.md](./DEPLOYMENT.md).

---

## 14. API Limitations

- **Forecast Horizon**: Open-Meteo provides up to 16 days of hourly forecasts; MET Norway provides ~9 days; US NWS provides ~7 days. Checkpoints outside the active provider's horizon are marked `forecast_available: false` and classified as `UNKNOWN`.
- **Snowfall in MET Norway Fallback**: MET Norway's compact endpoint provides liquid precipitation equivalent (`mm`) plus a weather `symbol_code`. When fallback is active during snow events, snowfall rate is estimated using a standard 10:1 snow-to-liquid ratio and flagged with `estimated_snow_from_liquid: true`.
- **Public OSRM Demo Server**: Intended for moderate traffic; caching (15-minute TTL) is enabled in Django to prevent duplicate queries.

---

## 15. Risk Calculation Methodology

Every checkpoint is classified independently on Wind (mph), Rain (in/hr), and Snow (in/hr):

| Condition | Low | Moderate | High | Severe | No Travel |
| --- | --- | --- | --- | --- | --- |
| **Wind (mph)** | `< 25` | `25 to < 35` | `35 to < 45` | `45 to < 55` | `>= 55` |
| **Rain (in/hr)** | `< 0.10` | `0.10 to < 0.25` | `0.25 to < 0.50` | `0.50 – 1.00` | `> 1.00` |
| **Snow (in/hr)** | `< 0.5` | `0.5 to < 1.0` | `1.0 to < 2.0` | `2.0 – 3.0` | `> 3.0` |

**Load Weight Overrides**:
1. Wind `>= 55 mph` → `NO TRAVEL` for every load.
2. Wind `45 to < 55 mph` with load `> 30,000 lb` → `NO TRAVEL`.
3. Wind `35 to < 45 mph` with load `> 40,000 lb` → `SEVERE`.

**Overall Checkpoint Risk**: Highest applicable risk across all components; `NO TRAVEL` is never downgraded; missing data is classified as `UNKNOWN` (never `LOW`).

**Segment Mileage Attribution**: Each checkpoint represents the corridor span between the midpoint to its predecessor and the midpoint to its successor (Voronoi partition), ensuring `low + moderate + high + severe + no_travel + unknown == total_distance_miles`.

---

## 16. Route Recommendation Methodology

Routes are compared strictly lexicographically (never using arbitrary weights):

1. **Safety Gate**: Routes with `NO TRAVEL` segments are marked unsafe and never recommended as safe.
2. **Fewest `SEVERE` miles**
3. **Fewest `HIGH` miles**
4. **Lowest distance-weighted average risk score** (`LOW=1, MODERATE=2, HIGH=3, SEVERE=4, NO_TRAVEL=5`)
5. **Shortest travel duration (minutes)**
