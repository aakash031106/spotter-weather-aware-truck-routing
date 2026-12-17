import { AlertOctagon, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import type { RoutePlanResponse } from "../../types/routing";

interface RecommendationBannerProps {
  data: RoutePlanResponse;
}

export function RecommendationBanner({ data }: RecommendationBannerProps) {
  const { recommendation, metadata, routes } = data;
  const anyIncomplete = routes.some((r) => r.risk_summary.has_incomplete_forecast);

  if (recommendation.all_routes_unsafe) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-purple-300 bg-purple-50 p-4 shadow-sm"
      >
        <div className="flex items-start gap-3">
          <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-purple-700" />
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-purple-950">
                {recommendation.headline}
              </h2>
              <span className="rounded-full bg-purple-200/80 px-2 py-0.5 text-[11px] font-semibold text-purple-900">
                DISPATCH HOLD
              </span>
            </div>
            <p className="text-sm text-purple-900">{recommendation.reason}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  {recommendation.headline}
                </h2>
                <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                  BEST ROUTE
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
              Weather: {metadata.weather_providers.join(", ") || "N/A"}
            </span>
          </div>
        </div>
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
