export type RiskLevel =
  | "LOW"
  | "MODERATE"
  | "HIGH"
  | "SEVERE"
  | "NO_TRAVEL"
  | "UNKNOWN";

export type CheckpointSpacing = 10 | 25 | 50;

export interface RoutePlanInput {
  origin: string;
  destination: string;
  departure_time: string;
  load_weight_lb: number;
  checkpoint_spacing_miles: CheckpointSpacing;
}

export interface GeocodedPoint {
  query: string;
  display_name: string;
  lat: number;
  lon: number;
  provider: string;
}

export interface CheckpointWeather {
  wind_mph: number | null;
  rain_in_hr: number | null;
  snow_in_hr: number | null;
  temperature_f: number | null;
  forecast_timestamp: string | null;
  provider: string | null;
  forecast_available: boolean;
  estimated_snow_from_liquid: boolean;
}

export interface RouteCheckpoint {
  index: number;
  distance_miles: number;
  lat: number;
  lon: number;
  cumulative_duration_seconds: number;
  eta_iso: string;
  is_origin: boolean;
  is_destination: boolean;
  weather: CheckpointWeather;
  risk_level: RiskLevel;
  wind_risk: RiskLevel;
  base_wind_risk: RiskLevel;
  rain_risk: RiskLevel;
  snow_risk: RiskLevel;
  load_override_applied: boolean;
  load_override_reason: string | null;
  has_missing_data: boolean;
  risk_explanation: string;
  risk_score: number | null;
}

export interface RouteRiskSummary {
  total_distance_miles: number;
  severe_miles: number;
  high_risk_miles: number;
  moderate_risk_miles: number;
  low_risk_miles: number;
  no_travel_miles: number;
  unknown_miles: number;
  no_travel_segments: number;
  severe_checkpoints: number;
  high_checkpoints: number;
  moderate_checkpoints: number;
  low_checkpoints: number;
  unknown_checkpoints: number;
  affected_checkpoints: number;
  average_risk_score: number | null;
  assessed_coverage_pct: number;
  is_safe: boolean;
  has_incomplete_forecast: boolean;
  safety_status: "SAFE" | "MODERATE" | "CAUTION" | "INCOMPLETE_FORECAST" | "NO_TRAVEL";
}

export interface EvaluatedRoute {
  id: string;
  name: string;
  corridor_summary: string;
  routing_provider: string;
  alternative_strategy?: "osrm_direct" | "osrm_via_waypoint" | string;
  distance_miles: number;
  duration_minutes: number;
  eta_arrival_utc: string;
  geometry: [number, number][];
  checkpoints: RouteCheckpoint[];
  risk_summary: RouteRiskSummary;
  rank: number;
  is_recommended: boolean;
  recommendation_reason: string;
}

export interface HeatmapPoint {
  lat: number;
  lon: number;
  route_ids: string[];
  risk_level: RiskLevel;
  intensity: number;
  wind_mph: number | null;
  rain_in_hr: number | null;
  snow_in_hr: number | null;
  temperature_f: number | null;
  forecast_available: boolean;
}

export interface HeatmapFrame {
  hour_offset: number;
  timestamp_utc: string;
  available_points: number;
  total_points: number;
  peak_risk: RiskLevel;
  points: HeatmapPoint[];
}

export interface HeatmapTimeline {
  base_time_utc: string;
  max_hours: number;
  frames: HeatmapFrame[];
}

export interface RoutePlanResponse {
  search_id?: number | null;
  request: {
    origin_query: string;
    destination_query: string;
    departure_time_utc: string;
    load_weight_lb: number;
    checkpoint_spacing_miles: CheckpointSpacing;
  };
  origin: GeocodedPoint;
  destination: GeocodedPoint;
  recommendation: {
    recommended_route_id: string | null;
    all_routes_unsafe: boolean;
    headline: string;
    reason: string;
    ranked_route_ids: string[];
  };
  routes: EvaluatedRoute[];
  heatmap_timeline: HeatmapTimeline;
  metadata: {
    weather_providers: string[];
    routing_provider: string;
    notes: string[];
    generated_at_utc: string;
  };
}

export interface RouteHistoryItem {
  id: number;
  origin_query: string;
  destination_query: string;
  origin_display: string;
  destination_display: string;
  departure_time: string;
  load_weight_lb: number;
  checkpoint_spacing_miles: CheckpointSpacing;
  recommended_route_name: string;
  all_routes_unsafe: boolean;
  route_count: number;
  created_at: string;
}
