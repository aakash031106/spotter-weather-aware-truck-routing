# Deployment Guide (Render)

This project includes a [render.yaml](./render.yaml) Infrastructure-as-Code Blueprint that deploys:

1. **PostgreSQL Database (`spotter-routing-db`)**
2. **Django + Gunicorn Web Service (`spotter-routing-api`)**
3. **Vite + React Static Site (`spotter-routing-web`)**

## Deploying via Render Blueprint

1. Push this repository to GitHub.
2. In Render Dashboard (or Render CLI), select **New → Blueprint** and connect the repository.
3. Render automatically provisions the PostgreSQL database, runs backend migrations (`python manage.py migrate`), collects static files, starts Gunicorn, and builds the frontend static bundle.
4. Set `VITE_API_BASE_URL` on `spotter-routing-web` to `https://<your-backend-service>.onrender.com/api` and `CORS_ALLOWED_ORIGINS` on `spotter-routing-api` to `https://<your-frontend-service>.onrender.com`.

## Post-Deployment Verification Checklist

- `GET https://<backend>/api/health/` returns `{"status": "ok", "database": "connected"}`.
- Homepage loads cleanly without console or CORS errors.
- Submitting `Chicago, IL` → `Detroit, MI` returns 3 real highway routes, checkpoints, ETAs, and weather forecasts.
- The Leaflet map loads real OpenStreetMap road tiles (CARTO fallback) with visible attribution and no frontend map key.
- Selecting each route card highlights its complete geometry, fits the map to that route, and updates only that route's weather checkpoints, risk mileage, and load warnings.
- Scrubbing the 0–48h slider updates the corridor heatmap intensity and peak weather stats.
