import { AlertOctagon, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import type { RoutePlanResponse } from "../../types/routing";
import { formatDuration, formatEta, formatMiles } from "../../utils/formatters";

interface RecommendationBannerProps {
  data: RoutePlanResponse;
}

const STATUS_LABELS: Record<string, { text: string; badgeClass: string }> = {
  SAFE: { text: "Safe", badgeClass: "bg-emerald-600 text-white" },
  MODERATE: { text: "Moderate Risk", badgeClass: "bg-amber-600 text-white" },
  CAUTION: { text: "Elevated Caution", badgeClass: "bg-orange-600 text-white" },
  INCOMPLETE_FORECAST: {
    text: "Provisional (Incomplete Forecast)",
    badgeClass: "bg-slate-700 text-white",
  },
  NO_TRAVEL: { text: "Dispatch Hold (No Travel)", badgeClass: "bg-purple-700 text-white" },
};

export function RecommendationBanner({ data }: RecommendationBannerProps) {
  const { recommendation, metadata, routes } = data;
  const recommendedRoute =
    routes.find((r) => r.id === recommendation.recommended_route_id) ?? routes[0];
  const recSummary = recommendedRoute?.risk_summary;
  const isProvisional = Boolean(recSummary?.has_incomplete_forecast);
  const anyIncomplete = routes.some((r) => r.risk_summary.has_incomplete_forecast);

  const statusMeta = recommendation.all_routes_unsafe
    ? STATUS_LABELS.NO_TRAVEL
    : isProvisional
    ? STATUS_LABELS.INCOMPLETE_FORECAST
    : STATUS_LABELS[recSummary?.safety_status || "SAFE"] ?? STATUS_LABELS.SAFE;

  const containerStyle = recommendation.all_routes_unsafe
    ? "border-purple-300 bg-purple-50"
    : isProvisional
    ? "border-amber-300 bg-amber-50/75"
    : "border-emerald-200 bg-emerald-50/70";

  return (
    <div className="space-y-3">
      <div
        role={recommendation.all_routes_unsafe ? "alert" : undefined}
        className={`rounded-xl border p-4 shadow-sm ${containerStyle}`}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            {recommendation.all_routes_unsafe ? (
              <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-purple-700" />
            ) : isProvisional ? (
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
            )}
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  {recommendation.headline}
                </h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
                >
                  {statusMeta.text}
                </span>
              </div>
              <p className="text-sm text-slate-700">{recommendation.reason}</p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
            <span className="rounded-md border border-slate-200 bg-white px-2 py-1 font-medium">
              Routing: {metadata.routing_provider.toUpperCase()}
            </span>
            <span className="rounded-md border border-slate-200 bg-white px-2 py-1 font-medium">
              Weather: {metadata.weather_providers.join(", ") || "Unavailable"}
            </span>
          </div>
        </div>

        {/* Executive Dispatch Summary Strip (strictly computed metrics) */}
        {recommendedRoute && recSummary && (
          <div
            aria-label="Executive route summary"
            className="mt-4 grid grid-cols-2 gap-2.5 border-t border-slate-200/80 pt-3.5 sm:grid-cols-3 lg:grid-cols-6"
          >
            <div className="rounded-lg border border-slate-200/80 bg-white/90 px-3 py-2">
              <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-500">
                {recommendation.all_routes_unsafe ? "Best Available" : "Recommended"}
              </span>
              <span className="mt-0.5 block truncate text-xs font-bold text-slate-900">
                {recommendation.all_routes_unsafe ? "None Safe" : recommendedRoute.name}
              </span>
            </div>
            <div className="rounded-lg border border-slate-200/80 bg-white/90 px-3 py-2">
              <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-500">
                Distance
              </span>
              <span className="mt-0.5 block text-xs font-bold text-slate-900 tabular-nums">
                {formatMiles(recommendedRoute.distance_miles)}
              </span>
            </div>
            <div className="rounded-lg border border-slate-200/80 bg-white/90 px-3 py-2">
              <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-500">
                Duration
              </span>
              <span className="mt-0.5 block text-xs font-bold text-slate-900 tabular-nums">
                {formatDuration(recommendedRoute.duration_minutes)}
              </span>
            </div>
            <div className="rounded-lg border border-slate-200/80 bg-white/90 px-3 py-2">
              <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-500">
                Arrival ETA
              </span>
              <span className="mt-0.5 block text-xs font-bold text-slate-900 tabular-nums">
                {formatEta(recommendedRoute.eta_arrival_utc)}
              </span>
            </div>
            <div className="rounded-lg border border-slate-200/80 bg-white/90 px-3 py-2">
              <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-500">
                Severe Exposure
              </span>
              <span
                className={`mt-0.5 block text-xs font-bold tabular-nums ${
                  recSummary.severe_miles > 0 ? "text-red-600" : "text-slate-900"
                }`}
              >
                {recSummary.severe_miles.toFixed(1)} mi
              </span>
            </div>
            <div className="rounded-lg border border-slate-200/80 bg-white/90 px-3 py-2">
              <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-500">
                Forecast Coverage
              </span>
              <span
                className={`mt-0.5 block text-xs font-bold tabular-nums ${
                  recSummary.has_incomplete_forecast ? "text-amber-700" : "text-slate-900"
                }`}
              >
                {recSummary.assessed_coverage_pct.toFixed(0)}%
                {recSummary.unknown_miles > 0 ? ` (${recSummary.unknown_miles.toFixed(1)} mi unk)` : ""}
              </span>
            </div>
          </div>
        )}
      </div>

      {(anyIncomplete || metadata.notes.length > 0) && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900">
          {anyIncomplete ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          ) : (
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          )}
          <div className="space-y-0.5">
            {metadata.notes.map((note, idx) => (
              <p key={idx}>{note}</p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
