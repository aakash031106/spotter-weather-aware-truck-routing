import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import L from "leaflet";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import * as api from "../services/api";
import type { RoutePlanResponse } from "../types/routing";

function makeMockResponse(allUnsafe = false): RoutePlanResponse {
  const frames = Array.from({ length: 49 }, (_, hour) => ({
    hour_offset: hour,
    timestamp_utc: new Date(Date.UTC(2026, 11, 17, 12 + hour, 0, 0)).toISOString(),
    available_points: 2,
    total_points: 2,
    peak_risk: (hour >= 12 ? "SEVERE" : "LOW") as "LOW" | "SEVERE",
    points: [
      {
        lat: 41.88,
        lon: -87.63,
        route_ids: ["route-1", "route-2", "route-3"],
        risk_level: (hour >= 12 ? "SEVERE" : "LOW") as "LOW" | "SEVERE",
        intensity: hour >= 12 ? 0.9 : 0.2,
        wind_mph: hour >= 12 ? 48.0 : 12.0,
        rain_in_hr: 0.0,
        snow_in_hr: 0.0,
        temperature_f: 33.0,
        forecast_available: true,
      },
    ],
  }));

  return {
    search_id: 1,
    request: {
      origin_query: "Chicago, IL",
      destination_query: "Detroit, MI",
      departure_time_utc: "2026-12-17T12:00:00Z",
      load_weight_lb: 42000,
      checkpoint_spacing_miles: 25,
    },
    origin: {
      query: "Chicago, IL",
      display_name: "Chicago, Illinois",
      lat: 41.8781,
      lon: -87.6298,
      provider: "photon",
    },
    destination: {
      query: "Detroit, MI",
      display_name: "Detroit, Michigan",
      lat: 42.3314,
      lon: -83.0458,
      provider: "photon",
    },
    recommendation: {
      recommended_route_id: allUnsafe ? null : "route-1",
      all_routes_unsafe: allUnsafe,
      headline: allUnsafe
        ? "No Safe Route Available — All Routes Flagged NO TRAVEL"
        : "Route 1 (I-94 E) Recommended",
      reason: allUnsafe
        ? "Every route option contains NO TRAVEL segments."
        : "Recommended: 0.0 severe mi, 0.0 high-risk mi, avg risk 1.00/5.0, travel time 4h 30m.",
      ranked_route_ids: ["route-1", "route-2", "route-3"],
    },
    routes: [
      {
        id: "route-1",
        name: "Route 1 (I-94 E)",
        corridor_summary: "I-94 E",
        routing_provider: "osrm",
        alternative_strategy: "osrm_direct",
        distance_miles: 281.5,
        duration_minutes: 270,
        eta_arrival_utc: "2026-12-17T16:30:00Z",
        geometry: [
          [41.8781, -87.6298],
          [42.3314, -83.0458],
        ],
        checkpoints: [
          {
            index: 1,
            distance_miles: 0,
            lat: 41.8781,
            lon: -87.6298,
            cumulative_duration_seconds: 0,
            eta_iso: "2026-12-17T12:00:00Z",
            is_origin: true,
            is_destination: false,
            weather: {
              wind_mph: 12.5,
              rain_in_hr: 0.0,
              snow_in_hr: 0.0,
              temperature_f: 34,
              forecast_timestamp: "2026-12-17T12:00:00Z",
              provider: "open-meteo",
              forecast_available: true,
              estimated_snow_from_liquid: false,
            },
            risk_level: allUnsafe ? "NO_TRAVEL" : "LOW",
            wind_risk: allUnsafe ? "NO_TRAVEL" : "LOW",
            base_wind_risk: allUnsafe ? "NO_TRAVEL" : "LOW",
            rain_risk: "LOW",
            snow_risk: "LOW",
            load_override_applied: false,
            load_override_reason: null,
            has_missing_data: false,
            risk_explanation: allUnsafe
              ? "Wind 58.0 mph (>= 55 mph) triggers NO TRAVEL."
              : "All conditions within LOW thresholds.",
            risk_score: allUnsafe ? 5 : 1,
          },
        ],
        risk_summary: {
          total_distance_miles: 281.5,
          severe_miles: 0,
          high_risk_miles: 0,
          moderate_risk_miles: 0,
          low_risk_miles: allUnsafe ? 0 : 281.5,
          no_travel_miles: allUnsafe ? 281.5 : 0,
          unknown_miles: 0,
          no_travel_segments: allUnsafe ? 1 : 0,
          severe_checkpoints: 0,
          high_checkpoints: 0,
          moderate_checkpoints: 0,
          low_checkpoints: allUnsafe ? 0 : 1,
          unknown_checkpoints: 0,
          affected_checkpoints: allUnsafe ? 1 : 0,
          average_risk_score: allUnsafe ? 5.0 : 1.0,
          assessed_coverage_pct: 100,
          is_safe: !allUnsafe,
          has_incomplete_forecast: false,
          safety_status: allUnsafe ? "NO_TRAVEL" : "SAFE",
        },
        rank: 1,
        is_recommended: !allUnsafe,
        recommendation_reason: allUnsafe
          ? "Unsafe — contains 1 NO TRAVEL segment(s)."
          : "Recommended: lowest risk.",
      },
      {
        id: "route-2",
        name: "Route 2 (I-80 E)",
        corridor_summary: "I-80 E",
        routing_provider: "osrm",
        distance_miles: 295.0,
        duration_minutes: 290,
        eta_arrival_utc: "2026-12-17T16:50:00Z",
        geometry: [
          [41.8781, -87.6298],
          [41.6, -85.0],
          [42.3314, -83.0458],
        ],
        checkpoints: [
          {
            index: 1,
            distance_miles: 0,
            lat: 41.8781,
            lon: -87.6298,
            cumulative_duration_seconds: 0,
            eta_iso: "2026-12-17T12:00:00Z",
            is_origin: true,
            is_destination: false,
            weather: {
              wind_mph: 38.0,
              rain_in_hr: 0.0,
              snow_in_hr: 0.0,
              temperature_f: 30,
              forecast_timestamp: "2026-12-17T12:00:00Z",
              provider: "open-meteo",
              forecast_available: true,
              estimated_snow_from_liquid: false,
            },
            risk_level: "SEVERE",
            wind_risk: "SEVERE",
            base_wind_risk: "HIGH",
            rain_risk: "LOW",
            snow_risk: "LOW",
            load_override_applied: true,
            load_override_reason: "Wind 38.0 mph with >40,000 lb load escalates to SEVERE.",
            has_missing_data: false,
            risk_explanation: "Wind 38.0 mph with 42,000 lb load (> 40,000 lb) escalates to SEVERE.",
            risk_score: 4,
          },
        ],
        risk_summary: {
          total_distance_miles: 295.0,
          severe_miles: 295.0,
          high_risk_miles: 0,
          moderate_risk_miles: 0,
          low_risk_miles: 0,
          no_travel_miles: 0,
          unknown_miles: 0,
          no_travel_segments: allUnsafe ? 1 : 0,
          severe_checkpoints: 1,
          high_checkpoints: 0,
          moderate_checkpoints: 0,
          low_checkpoints: 0,
          unknown_checkpoints: 0,
          affected_checkpoints: 1,
          average_risk_score: 4.0,
          assessed_coverage_pct: 100,
          is_safe: !allUnsafe,
          has_incomplete_forecast: false,
          safety_status: allUnsafe ? "NO_TRAVEL" : "CAUTION",
        },
        rank: 2,
        is_recommended: false,
        recommendation_reason: "295.0 severe mi.",
      },
      {
        id: "route-3",
        name: "Route 3 (US-12 E)",
        corridor_summary: "US-12 E",
        routing_provider: "osrm",
        alternative_strategy: "osrm_via_waypoint",
        distance_miles: 310.0,
        duration_minutes: 320,
        eta_arrival_utc: "2026-12-17T17:20:00Z",
        geometry: [
          [41.8781, -87.6298],
          [42.1, -85.0],
          [42.3314, -83.0458],
        ],
        checkpoints: [
          {
            index: 1,
            distance_miles: 0,
            lat: 41.8781,
            lon: -87.6298,
            cumulative_duration_seconds: 0,
            eta_iso: "2026-12-17T12:00:00Z",
            is_origin: true,
            is_destination: false,
            weather: {
              wind_mph: 27.0,
              rain_in_hr: 0.15,
              snow_in_hr: 0.0,
              temperature_f: 36,
              forecast_timestamp: "2026-12-17T12:00:00Z",
              provider: "open-meteo",
              forecast_available: true,
              estimated_snow_from_liquid: false,
            },
            risk_level: "MODERATE",
            wind_risk: "MODERATE",
            base_wind_risk: "MODERATE",
            rain_risk: "MODERATE",
            snow_risk: "LOW",
            load_override_applied: false,
            load_override_reason: null,
            has_missing_data: false,
            risk_explanation: "Wind 27.0 mph classified as MODERATE.",
            risk_score: 2,
          },
        ],
        risk_summary: {
          total_distance_miles: 310.0,
          severe_miles: 0,
          high_risk_miles: 0,
          moderate_risk_miles: 310.0,
          low_risk_miles: 0,
          no_travel_miles: 0,
          unknown_miles: 0,
          no_travel_segments: allUnsafe ? 1 : 0,
          severe_checkpoints: 0,
          high_checkpoints: 0,
          moderate_checkpoints: 1,
          low_checkpoints: 0,
          unknown_checkpoints: 0,
          affected_checkpoints: 1,
          average_risk_score: 2.0,
          assessed_coverage_pct: 100,
          is_safe: !allUnsafe,
          has_incomplete_forecast: false,
          safety_status: allUnsafe ? "NO_TRAVEL" : "MODERATE",
        },
        rank: 3,
        is_recommended: false,
        recommendation_reason: "310.0 moderate mi.",
      },
    ],
    heatmap_timeline: {
      base_time_utc: "2026-12-17T12:00:00Z",
      max_hours: 48,
      frames,
    },
    metadata: {
      weather_providers: ["open-meteo"],
      routing_provider: "osrm",
      notes: [],
      generated_at_utc: "2026-12-17T12:00:00Z",
    },
  };
}

function renderApp() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <App />
    </QueryClientProvider>
  );
}

describe("Spotter Weather-Aware Truck Routing UI", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(L.map).mockClear();
    vi.mocked(L.tileLayer).mockClear();
    vi.spyOn(api, "checkHealth").mockResolvedValue({ status: "ok", database: "connected" });
    vi.spyOn(api, "fetchRouteHistory").mockResolvedValue([]);
  });

  it("validates identical origin and destination before submitting", async () => {
    const planSpy = vi.spyOn(api, "planRoutes");
    const user = userEvent.setup();
    renderApp();

    const destInput = screen.getByLabelText("Destination");
    await user.clear(destInput);
    await user.type(destInput, "Chicago, IL");
    await user.click(screen.getByRole("button", { name: /Find Safest Routes/i }));

    expect(await screen.findByText(/Destination must differ from origin/i)).toBeInTheDocument();
    expect(planSpy).not.toHaveBeenCalled();
  });

  it("renders 3 routes, handles route selection, and updates 48h forecast slider", async () => {
    vi.spyOn(api, "planRoutes").mockResolvedValue(makeMockResponse(false));
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("button", { name: /Find Safest Routes/i }));

    expect(await screen.findByText(/Route 1 \(I-94 E\) Recommended/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Executive route summary")).toBeInTheDocument();
    expect(screen.getByText(/Compare routes/i)).toBeInTheDocument();
    expect(screen.getByText(/Via-Waypoint/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Route details.*Route 1 \(I-94 E\)/i })).toBeInTheDocument();

    const route3Card = screen.getByRole("button", { name: /Route 3 \(US-12 E\)/i });
    await user.click(route3Card);
    expect(
      await screen.findByRole("heading", { name: /Route details.*Route 3 \(US-12 E\)/i })
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "Route checkpoint details" }))
        .getAllByText("310.0 mi").length
    ).toBeGreaterThan(0);

    // Select Route 2 card and confirm checkpoint table switches to Route 2
    const route2Card = screen.getByRole("button", { name: /Route 2 \(I-80 E\)/i });
    await user.click(route2Card);
    expect(
      await screen.findByRole("heading", { name: /Route details.*Route 2 \(I-80 E\)/i })
    ).toBeInTheDocument();
    expect(screen.getAllByText(/escalates to SEVERE/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/1 load-specific safety warning/i)).toBeInTheDocument();
    const route2Checkpoint = screen.getByRole("row", {
      name: /Checkpoint 1, 0\.0 miles, SEVERE risk/i,
    });
    await user.click(route2Checkpoint);
    expect(route2Checkpoint).toHaveAttribute("aria-selected", "true");

    const mapInstance = vi.mocked(L.map).mock.results[0]?.value;
    expect(mapInstance?.fitBounds).toHaveBeenCalledTimes(3);
    expect(vi.mocked(L.tileLayer).mock.calls[0]?.[0]).toContain("tile.openstreetmap.org");

    // Scrub 48h forecast slider to +12h and switch heatmap layer to Wind
    const slider = screen.getByLabelText("48-hour forecast slider");
    fireEvent.change(slider, { target: { value: "12" } });
    expect(screen.getByText("+12h Forecast")).toBeInTheDocument();
    expect(screen.getByText("48.0 mph")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Wind" }));
    expect(screen.getByText("Wind speed · mph")).toBeInTheDocument();
  });

  it("displays NO TRAVEL alert when all routes are unsafe", async () => {
    vi.spyOn(api, "planRoutes").mockResolvedValue(makeMockResponse(true));
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("button", { name: /Find Safest Routes/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/No Safe Route Available — All Routes Flagged NO TRAVEL/i)
      ).toBeInTheDocument();
    });
  });

  it("renders error alert when API fails", async () => {
    vi.spyOn(api, "planRoutes").mockRejectedValue(new api.ApiError("Geocoding failed", 422));
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("button", { name: /Find Safest Routes/i }));
    expect(await screen.findByText(/Unable to Complete Route Analysis/i)).toBeInTheDocument();
    expect(screen.getByText(/Geocoding failed/i)).toBeInTheDocument();
  });

  it("shows loading skeleton during request and supports spacing selection and checkpoint filtering", async () => {
    let resolveFn!: (val: RoutePlanResponse) => void;
    const pendingPromise = new Promise<RoutePlanResponse>((resolve) => {
      resolveFn = resolve;
    });
    const planSpy = vi.spyOn(api, "planRoutes").mockReturnValue(pendingPromise);
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("button", { name: "10 mi" }));
    await user.click(screen.getByRole("button", { name: /Find Safest Routes/i }));

    expect(screen.getByLabelText("Loading route analysis")).toBeInTheDocument();
    expect(planSpy).toHaveBeenCalledWith(
      expect.objectContaining({ checkpoint_spacing_miles: 10 })
    );

    resolveFn(makeMockResponse(false));
    expect(await screen.findByText(/Route 1 \(I-94 E\) Recommended/i)).toBeInTheDocument();

    // Route 1 checkpoint is LOW; toggling Filter Elevated Only should show empty elevated message
    await user.click(screen.getByRole("button", { name: /Filter Elevated Only/i }));
    expect(
      await screen.findByText(/All checkpoints on this route are LOW risk/i)
    ).toBeInTheDocument();
  });

  it("shows provisional forecast warning and ESTIMATED snowfall indicator when applicable", async () => {
    const resp = makeMockResponse(false);
    resp.routes[0].risk_summary.has_incomplete_forecast = true;
    resp.routes[0].risk_summary.assessed_coverage_pct = 50;
    resp.routes[0].risk_summary.unknown_checkpoints = 1;
    resp.routes[0].risk_summary.unknown_miles = 140.5;
    resp.routes[0].checkpoints[0].weather.provider = "met-norway";
    resp.routes[0].checkpoints[0].weather.estimated_snow_from_liquid = true;
    resp.routes[0].checkpoints[0].weather.snow_in_hr = 0.6;

    vi.spyOn(api, "planRoutes").mockResolvedValue(resp);
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("button", { name: /Find Safest Routes/i }));

    expect(
      await screen.findByText(/Provisional \(Incomplete Forecast\)/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/ESTIMATED/i)).toBeInTheDocument();
    expect(screen.getByText(/10:1 snow est\./i)).toBeInTheDocument();
  });
});
