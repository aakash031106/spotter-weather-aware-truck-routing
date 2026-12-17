import { AlertTriangle, Award, Clock, Map, Route, ShieldAlert } from "lucide-react";
import type { EvaluatedRoute, RiskLevel } from "../../types/routing";
import {
  ROUTE_COLORS,
  formatDuration,
  formatEta,
  formatMiles,
} from "../../utils/formatters";
import { RiskBadge } from "../../components/RiskBadge";

interface RouteComparisonCardsProps {
  routes: EvaluatedRoute[];
  selectedRouteId: string;
  onSelectRoute: (routeId: string) => void;
}

function getSafetyBadgeLevel(route: EvaluatedRoute): RiskLevel {
  const s = route.risk_summary;
  if (!s.is_safe) return "NO_TRAVEL";
  if (s.severe_miles > 0) return "SEVERE";
  if (s.high_risk_miles > 0) return "HIGH";
  if (s.has_incomplete_forecast) return "UNKNOWN";
  if (s.moderate_risk_miles > 0) return "MODERATE";
  return "LOW";
}

export function RouteComparisonCards({
  routes,
  selectedRouteId,
  onSelectRoute,
}: RouteComparisonCardsProps) {
  return (
    <section aria-label="Route comparison">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900">Compare routes</h3>
          <p className="mt-0.5 text-xs text-slate-500">{routes.length} alternatives ranked by weather risk and travel time</p>
        </div>
        <span className="text-xs text-slate-500" title="Fewest severe miles, then high-risk miles, average risk, and duration">
          Safety ranking <span aria-hidden="true">ⓘ</span>
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {routes.map((route, idx) => {
          const isSelected = route.id === selectedRouteId;
          const color = ROUTE_COLORS[idx % ROUTE_COLORS.length];
          const s = route.risk_summary;
          const badgeLevel = getSafetyBadgeLevel(route);
          const isViaWaypoint = route.alternative_strategy === "osrm_via_waypoint";

          return (
            <button
              key={route.id}
              type="button"
              onClick={() => onSelectRoute(route.id)}
              aria-pressed={isSelected}
              className={`group flex flex-col justify-between rounded-xl border p-4 text-left transition ${
                isSelected
                  ? "border-spotter-700 bg-white ring-2 ring-spotter-600/25 shadow-md"
                  : "border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full ring-2 ring-white shadow-sm"
                      style={{ backgroundColor: color }}
                    />
                    <span className="truncate text-sm font-bold text-slate-900">
                      {route.name}
                    </span>
                  </div>
                  <RiskBadge level={badgeLevel} />
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
                    Rank #{route.rank}
                  </span>
                  {route.is_recommended && !s.has_incomplete_forecast && (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                      <Award className="h-3 w-3" />
                      Recommended
                    </span>
                  )}
                  {route.is_recommended && s.has_incomplete_forecast && (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">
                      <AlertTriangle className="h-3 w-3" />
                      Provisional Pick
                    </span>
                  )}
                  {!route.is_recommended && s.has_incomplete_forecast && s.is_safe && (
                    <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
                      <AlertTriangle className="h-3 w-3 text-amber-600" />
                      Incomplete Forecast
                    </span>
                  )}
                  {!s.is_safe && (
                    <span className="inline-flex items-center gap-1 rounded bg-purple-100 px-1.5 py-0.5 text-[11px] font-semibold text-purple-800">
                      <ShieldAlert className="h-3 w-3" />
                      Unsafe ({s.no_travel_segments} seg)
                    </span>
                  )}
                  {isViaWaypoint && (
                    <span
                      className="inline-flex items-center gap-1 rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-800 ring-1 ring-sky-200"
                      title="Discovered via perpendicular OSRM highway offset waypoint"
                    >
                      <Route className="h-2.5 w-2.5" />
                      Via-Waypoint
                    </span>
                  )}
                </div>

                <div className="mt-3.5 grid grid-cols-2 gap-2 rounded-lg border border-slate-100 bg-slate-50/80 p-2.5 text-xs">
                  <div>
                    <div className="flex items-center gap-1 text-[11px] text-slate-500">
                      <Map className="h-3 w-3" />
                      Distance
                    </div>
                    <div className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                      {formatMiles(route.distance_miles)}
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center gap-1 text-[11px] text-slate-500">
                      <Clock className="h-3 w-3" />
                      Duration
                    </div>
                    <div className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                      {formatDuration(route.duration_minutes)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">ETA Arrival</div>
                    <div className="mt-0.5 font-medium text-slate-800 tabular-nums">
                      {formatEta(route.eta_arrival_utc)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Avg Risk</div>
                    <div className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                      {s.average_risk_score !== null
                        ? `${s.average_risk_score.toFixed(2)} / 5.0`
                        : "Unknown"}
                    </div>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-1.5 text-xs sm:grid-cols-4">
                  <div className="rounded-md border border-slate-100 px-2 py-1.5">
                    <span className="block text-[10px] text-slate-500">Severe mi</span>
                    <p
                      className={`font-bold tabular-nums ${
                        s.severe_miles > 0 ? "text-red-600" : "text-slate-900"
                      }`}
                    >
                      {s.severe_miles.toFixed(1)}
                    </p>
                  </div>
                  <div className="rounded-md border border-slate-100 px-2 py-1.5">
                    <span className="block text-[10px] text-slate-500">High mi</span>
                    <p
                      className={`font-bold tabular-nums ${
                        s.high_risk_miles > 0 ? "text-orange-600" : "text-slate-900"
                      }`}
                    >
                      {s.high_risk_miles.toFixed(1)}
                    </p>
                  </div>
                  <div className="rounded-md border border-slate-100 px-2 py-1.5">
                    <span className="block text-[10px] text-slate-500">Moderate mi</span>
                    <p
                      className={`font-bold tabular-nums ${
                        s.moderate_risk_miles > 0 ? "text-amber-700" : "text-slate-900"
                      }`}
                    >
                      {s.moderate_risk_miles.toFixed(1)}
                    </p>
                  </div>
                  <div className="rounded-md border border-slate-100 px-2 py-1.5">
                    <span className="block text-[10px] text-slate-500">Unknown mi</span>
                    <p className={`font-bold tabular-nums ${s.unknown_miles > 0 ? "text-slate-600" : "text-slate-900"}`}>
                      {s.unknown_miles.toFixed(1)}
                    </p>
                  </div>
                </div>

                {/* Forecast coverage transparency bar */}
                <div className="mt-2.5 flex items-center justify-between rounded-md border border-slate-100 bg-slate-50/70 px-2.5 py-1.5 text-[11px]">
                  <span className="text-slate-600">
                    Forecast coverage:{" "}
                    <strong
                      className={`tabular-nums ${
                        s.has_incomplete_forecast ? "text-amber-800" : "text-slate-900"
                      }`}
                    >
                      {s.assessed_coverage_pct.toFixed(0)}%
                    </strong>
                  </span>
                  <span className="text-slate-500 tabular-nums">
                    {s.unknown_checkpoints > 0
                      ? `${s.unknown_checkpoints} cp / ${s.unknown_miles.toFixed(1)} mi unknown`
                      : "All checkpoints verified"}
                  </span>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-100 pt-2.5">
                <p className="line-clamp-2 text-xs leading-relaxed text-slate-600">
                  {route.recommendation_reason}
                </p>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${isSelected ? "bg-spotter-900 text-white" : "bg-slate-100 text-slate-700"}`}>
                  {isSelected ? "Viewing details" : "View details"}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
