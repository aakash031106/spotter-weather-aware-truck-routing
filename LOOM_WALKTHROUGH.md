# Loom Walkthrough Script (5–10 Minutes)

**Target Duration:** ~7 minutes  
**Setup Before Recording:**
1. Open the deployed application URL in Chrome at 1440×900 resolution.
2. Have the GitHub repository open in a second tab.
3. Have a terminal or `README.md` / `risk_engine/classifier.py` ready if showing code briefly.

---

## Narration Script

### 1. Introduction & Problem Statement (0:00 – 0:50)
> "Hi, I'm Aakash, and this is Spotter AI, my weather-aware truck routing application for the full-stack developer assessment.
> In freight dispatch, checking current weather at the origin city isn't enough—a truck departing in clear skies can drive into a 50-mph crosswind or heavy snow squall three hours down the interstate. And load weight changes the risk equation: a high-profile trailer over 30,000 or 40,000 pounds faces severe rollover risk at wind speeds that a lighter load can handle.  
> This application helps drivers and dispatchers evaluate three real driving routes against forecasted weather at each checkpoint's exact projected arrival time."

### 2. Technology Architecture (0:50 – 1:40)
> "On the frontend, I built a React, TypeScript, Vite, and Tailwind CSS dashboard using TanStack React Query, React Hook Form, and Leaflet with a custom Canvas weather heatmap layer.  
> On the backend, I built a modular Django and Django REST Framework service organized into dedicated `routing`, `weather`, `risk_engine`, `recommendations`, and `api` modules, backed by PostgreSQL in production.  
> For external data, geocoding uses Photon with Nominatim fallback, routing uses OSRM with real road-network via-waypoint generation when fewer than three direct alternatives exist, and weather uses batched Open-Meteo forecasts with automatic fallback to US NWS and MET Norway."

### 3. Planning a Delivery (1:40 – 2:30)
> "The dashboard keeps the trip planner front and center. I'll enter **Chicago, IL** and **Detroit, MI**, choose the departure date and time, set the load to **42,000 pounds**, and use a **25-mile** checkpoint interval. The load matters because Spotter AI applies its existing heavier-load crosswind rules. I'll select **Find Safest Routes**."

### 4. Generating 3 Routes & Recommendation Logic (2:30 – 3:40)
> "The backend geocodes both endpoints, retrieves three distinct highway corridors from OSRM (flagging any perpendicular `Via-Waypoint` discovery), interpolates checkpoints every 25 miles using step-level cumulative travel durations rather than naive uniform division, and fetches hourly forecasts matched to each checkpoint's exact UTC arrival hour.  
> The recommendation summary highlights the top-ranked corridor. The three route cards compare distance, travel time, arrival, risk level, severe and high-risk miles, unknown-weather miles, and forecast coverage. Selecting any card immediately highlights the complete route and fits it on the map—without calling route planning again. The detail panel switches to that route's checkpoints, mileage distribution, weather, and load warnings. Spotter AI ranks using its strict priority order:
> 1. Fewest Severe miles,  
> 2. Fewest High-risk miles,  
> 3. Lowest distance-weighted average risk score, and  
> 4. Shortest travel time.  
> Any route containing a `NO TRAVEL` segment is flagged unsafe and never recommended as safe, and incomplete forecasts are explicitly marked provisional."

### 5. Interactive Map & Route Details (3:40 – 4:50)
> "The map uses OpenStreetMap road tiles with visible attribution and a CARTO fallback; it requires no frontend API key. All available route geometries are drawn with origin and destination markers. Selecting a route card or line highlights the full corridor and zooms to it. Clicking a checkpoint shows its arrival time, wind, rain, snow, temperature, forecast source, and risk explanation. The selected-route detail panel also shows the risk-mile breakdown and any load-specific warning."

### 6. Demonstrating the 0–48 Hour Heatmap Slider (4:50 – 5:50)
> "Now let's explore the 0–48 hour corridor weather heatmap. The layer switcher offers `Overall Risk`, `Wind`, `Rain`, and `Snow`, each with its own legend, and the forecast slider or Play button scrubs hour by hour from departure (`+0h`) out to `+48h`.
> As I move the slider across `+12h`, `+24h`, and `+36h`, the Canvas heatmap intensity along the corridor updates dynamically along with the live Max Wind, Max Rain, Max Snow, and Peak Risk readouts for that hour, powered by the real hourly forecast timeline."

### 7. Risk Engine & Verification (5:50 – 6:40)
> "The safety engine preserves its wind, rain, snow, and load thresholds. It never downgrades `NO TRAVEL`, treats missing forecasts as `UNKNOWN`, and labels 10:1 MET Norway snowfall estimates. The backend suite covers 59 checks, and the frontend suite verifies the planner, selection across all three route details, map refitting, forecast timeline, weather layers, and error states."

### 8. GitHub Repository & Live Deployment Wrap-Up (6:40 – 7:15)
> "Switching over to GitHub, here is the full source repository with modular backend/frontend code, architecture docs, API documentation, and Render deployment configuration. And we're running live on the deployed public URL right now. Thanks for watching!"
