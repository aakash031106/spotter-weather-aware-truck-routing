# Loom Walkthrough Script (5–10 Minutes)

**Target Duration:** ~7 minutes  
**Setup Before Recording:**
1. Open the deployed application URL in Chrome at 1440×900 resolution.
2. Have the GitHub repository open in a second tab.
3. Have a terminal or `README.md` / `risk_engine/classifier.py` ready if showing code briefly.

---

## Narration Script

### 1. Introduction & Problem Statement (0:00 – 0:50)
> "Hi, I'm Aakash, and this is my Weather-Aware Truck Routing full-stack application for the Spotter AI assessment.  
> In freight dispatch, checking current weather at the origin city isn't enough—a truck departing in clear skies can drive into a 50-mph crosswind or heavy snow squall three hours down the interstate. And load weight changes the risk equation: a high-profile trailer over 30,000 or 40,000 pounds faces severe rollover risk at wind speeds that a lighter load can handle.  
> This application helps drivers and dispatchers evaluate three real driving routes against forecasted weather at each checkpoint's exact projected arrival time."

### 2. Technology Architecture (0:50 – 1:40)
> "On the frontend, I built a React, TypeScript, Vite, and Tailwind CSS dashboard using TanStack React Query, React Hook Form, and Leaflet with a custom Canvas weather heatmap layer.  
> On the backend, I built a modular Django and Django REST Framework service organized into dedicated `routing`, `weather`, `risk_engine`, `recommendations`, and `api` modules, backed by PostgreSQL in production.  
> For external data, geocoding uses Photon with Nominatim fallback, routing uses OSRM with real road-network via-waypoint generation when fewer than three direct alternatives exist, and weather uses batched Open-Meteo forecasts with automatic fallback to US NWS and MET Norway."

### 3. Entering Inputs & Setting Load / Sampling Parameters (1:40 – 2:30)
> "Let's plan a trip. In the Route & Load Parameters panel, I'll enter **Chicago, IL** as the origin and **Detroit, MI** as the destination, choose our departure date and time, and set a truck load weight of **42,000 pounds**—which activates the >40,000 lb severe crosswind rule.  
> Below that, dispatchers can select **10, 25, or 50-mile** weather sampling intervals. I'll select **25 miles** and click **Analyze Safest Routes**."

### 4. Generating 3 Routes & Recommendation Logic (2:30 – 3:40)
> "The backend geocodes both endpoints, retrieves three distinct highway corridors from OSRM (flagging any perpendicular `Via-Waypoint` discovery), interpolates checkpoints every 25 miles using step-level cumulative travel durations rather than naive uniform division, and fetches hourly forecasts matched to each checkpoint's exact UTC arrival hour.  
> At the top, the Recommendation Banner and 6-metric Executive Summary strip highlight the winning corridor, distance, duration, arrival ETA, severe-risk exposure, and forecast coverage %. Notice the three Route Comparison Cards below follow Spotter AI's strict lexicographic priority order:  
> 1. Fewest Severe miles,  
> 2. Fewest High-risk miles,  
> 3. Lowest distance-weighted average risk score, and  
> 4. Shortest travel time.  
> Any route containing a `NO TRAVEL` segment is flagged unsafe and never recommended as safe, and incomplete forecasts are explicitly marked provisional."

### 5. Interactive Map & Exploring Checkpoints (3:40 – 4:50)
> "On the interactive map, all three routes are plotted in distinct colors with origin and destination pins, and clicking any route card or polyline updates the highlighted corridor and checkpoint pins.  
> Clicking a checkpoint pin opens its ETA, wind speed, rain, snow, temperature, and exact rule explanation.  
> Scrolling down to the Checkpoint Weather & ETA Log table, we see the corridor mileage distribution bar and every checkpoint's timestamp, measurements, and load-override indicators."

### 6. Demonstrating the 0–48 Hour Heatmap Slider (4:50 – 5:50)
> "Now let's test the 0–48 hour corridor weather heatmap. Using the layer switcher in the toolbar (`Overall Risk`, `Wind`, `Rain`, `Snow`) and the forecast slider—or clicking Play—scrubs hour by hour from departure (`+0h`) out to `+48h`.  
> As I move the slider across `+12h`, `+24h`, and `+36h`, the Canvas heatmap intensity along the corridor updates dynamically along with the live Max Wind, Max Rain, Max Snow, and Peak Risk readouts for that hour, powered by the real hourly forecast timeline."

### 7. Risk Engine, Code Quality & Testing (5:50 – 6:40)
> "Under the hood, the risk engine covers every wind, rain, snow, and load boundary, never downgrades `NO TRAVEL`, classifies missing forecast data as `UNKNOWN` instead of `LOW`, and labels any 10:1 snow-to-liquid MET Norway fallback values as `ESTIMATED`. All 59 backend pytest tests and 6 frontend Vitest/ESLint/TypeScript checks pass."

### 8. GitHub Repository & Live Deployment Wrap-Up (6:40 – 7:15)
> "Switching over to GitHub, here is the full source repository with modular backend/frontend code, architecture docs, API documentation, and Render deployment configuration. And we're running live on the deployed public URL right now. Thanks for watching!"
