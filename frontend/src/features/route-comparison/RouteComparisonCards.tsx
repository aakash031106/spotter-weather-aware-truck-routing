import { Award, Clock, Map, ShieldAlert } from "lucide-react";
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
      <div className="mb-2.5 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900">
          Route Alternatives ({routes.length})
        </h3>
        <span className="text-xs text-slate-500">
          Ranked by Severe mi → High mi → Avg risk → Duration
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {routes.map((route, idx) => {
          const isSelected = route.id === selectedRouteId;
          const color = ROUTE_COLORS[idx % ROUTE_COLORS.length];
          const s = route.risk_summary;
          const badgeLevel = getSafetyBadgeLevel(route);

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
                  {route.is_recommended && (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                      <Award className="h-3 w-3" />
                      Recommended
                    </span>
                  )}
                  {!s.is_safe && (
                    <span className="inline-flex items-center gap-1 rounded bg-purple-100 px-1.5 py-0.5 text-[11px] font-semibold text-purple-800">
                      <ShieldAlert className="h-3 w-3" />
                      Unsafe ({s.no_travel_segments} seg)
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

                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-md border border-slate-100 px-2.5 py-1.5">
                    <span className="text-[11px] text-slate-500">Severe miles</span>
                    <p
                      className={`font-bold tabular-nums ${
                        s.severe_miles > 0 ? "text-red-600" : "text-slate-900"
                      }`}
                    >
                      {s.severe_miles.toFixed(1)} mi
                    </p>
                  </div>
                  <div className="rounded-md border border-slate-100 px-2.5 py-1.5">
                    <span className="text-[11px] text-slate-500">High-risk miles</span>
                    <p
                      className={`font-bold tabular-nums ${
                        s.high_risk_miles > 0 ? "text-orange-600" : "text-slate-900"
                      }`}
                    >
                      {s.high_risk_miles.toFixed(1)} mi
                    </p>
                  </div>
                </div>
              </div>

              <p className="mt-3 border-t border-slate-100 pt-2.5 text-xs leading-relaxed text-slate-600">
                {route.recommendation_reason}
              </p>
            </button>
          );
        })}
      </div>
    </section>
  );
}
