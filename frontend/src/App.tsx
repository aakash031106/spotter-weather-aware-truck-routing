import { useEffect, useState } from "react";
import { AlertCircle, CloudRainWind, Compass, ShieldCheck } from "lucide-react";
import { AppHeader } from "./layouts/AppHeader";
import { RoutePlannerForm } from "./features/route-planner/RoutePlannerForm";
import { RecommendationBanner } from "./features/recommendations/RecommendationBanner";
import { RouteComparisonCards } from "./features/route-comparison/RouteComparisonCards";
import { RouteWeatherMap } from "./features/weather-map/RouteWeatherMap";
import { CheckpointTable } from "./features/checkpoint-details/CheckpointTable";
import { SkeletonDashboard } from "./components/SkeletonDashboard";
import { RiskRulesModal } from "./components/RiskRulesModal";
import {
  useApiHealth,
  useLoadSavedRouteMutation,
  usePlanRoutesMutation,
  useRouteHistory,
} from "./hooks/useRoutePlanning";
import type { RoutePlanInput, RoutePlanResponse } from "./types/routing";

export function App() {
  const [planResult, setPlanResult] = useState<RoutePlanResponse | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string>("");
  const [selectedCheckpointIdx, setSelectedCheckpointIdx] = useState<number | null>(null);
  const [rulesModalOpen, setRulesModalOpen] = useState(false);

  const healthQuery = useApiHealth();
  const historyQuery = useRouteHistory();
  const planMutation = usePlanRoutesMutation();
  const loadSavedMutation = useLoadSavedRouteMutation();

  const isLoading = planMutation.isPending || loadSavedMutation.isPending;
  const activeError = planMutation.error || loadSavedMutation.error;

  const applyPlanResult = (result: RoutePlanResponse) => {
    setPlanResult(result);
    const defaultId =
      result.recommendation.recommended_route_id || result.routes[0]?.id || "";
    setSelectedRouteId(defaultId);
    setSelectedCheckpointIdx(null);
  };

  const handlePlanSubmit = (payload: RoutePlanInput) => {
    planMutation.mutate(payload, {
      onSuccess: applyPlanResult,
    });
  };

  const handleSelectHistory = (id: number) => {
    loadSavedMutation.mutate(id, {
      onSuccess: applyPlanResult,
    });
  };

  useEffect(() => {
    if (!planResult) return;
    if (!planResult.routes.some((r) => r.id === selectedRouteId)) {
      setSelectedRouteId(planResult.routes[0]?.id || "");
    }
  }, [planResult, selectedRouteId]);

  const selectedRoute =
    planResult?.routes.find((r) => r.id === selectedRouteId) ?? planResult?.routes[0];

  const apiHealthy =
    healthQuery.isSuccess && healthQuery.data.status === "ok"
      ? true
      : healthQuery.isError
      ? false
      : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <AppHeader
        apiHealthy={apiHealthy}
        onOpenRulesModal={() => setRulesModalOpen(true)}
      />

      <main className="mx-auto w-full max-w-[1480px] flex-1 px-4 py-6 sm:px-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* Left sidebar: Route Planner & Recent Searches */}
          <div className="lg:col-span-4 xl:col-span-3">
            <RoutePlannerForm
              onSubmitPlan={handlePlanSubmit}
              isLoading={isLoading}
              history={historyQuery.data ?? []}
              onSelectHistory={handleSelectHistory}
            />
          </div>

          {/* Main Workspace */}
          <div className="lg:col-span-8 xl:col-span-9 space-y-6">
            {activeError && (
              <div
                role="alert"
                className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 shadow-sm"
              >
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                <div>
                  <h3 className="font-semibold">Unable to Complete Route Analysis</h3>
                  <p className="mt-0.5 text-red-800">{activeError.message}</p>
                </div>
              </div>
            )}

            {isLoading && <SkeletonDashboard />}

            {!isLoading && !planResult && (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
                <div className="max-w-2xl space-y-4">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-spotter-50 px-3 py-1 text-xs font-semibold text-spotter-800 ring-1 ring-spotter-500/20">
                    <Compass className="h-3.5 w-3.5" />
                    Dispatch Intelligence Ready
                  </span>
                  <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                    Plan Weather-Aware Freight Corridors
                  </h1>
                  <p className="text-sm leading-relaxed text-slate-600">
                    Enter your origin, destination, departure time, truck load weight, and weather
                    sampling interval (10, 25, or 50 miles) to evaluate up to 3 real highway
                    alternatives against forecasted conditions at each checkpoint&apos;s exact ETA.
                  </p>

                  <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-3">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                      <CloudRainWind className="h-5 w-5 text-spotter-700" />
                      <h2 className="mt-2 text-xs font-semibold text-slate-900">
                        ETA-Matched Forecasts
                      </h2>
                      <p className="mt-1 text-xs text-slate-600">
                        Samples wind, rain, and snow at your truck&apos;s projected arrival hour for
                        every corridor checkpoint.
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                      <ShieldCheck className="h-5 w-5 text-spotter-700" />
                      <h2 className="mt-2 text-xs font-semibold text-slate-900">
                        Load-Weighted Risk Rules
                      </h2>
                      <p className="mt-1 text-xs text-slate-600">
                        Automatically escalates crosswind hazards for loads over 30,000 lb and
                        40,000 lb and flags NO TRAVEL corridors.
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                      <Compass className="h-5 w-5 text-spotter-700" />
                      <h2 className="mt-2 text-xs font-semibold text-slate-900">
                        48h Corridor Heatmap
                      </h2>
                      <p className="mt-1 text-xs text-slate-600">
                        Scrub the 0–48 hour forecast slider to inspect shifting storm intensity
                        along all candidate routes.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {!isLoading && planResult && (
              <>
                <RecommendationBanner data={planResult} />

                <RouteComparisonCards
                  routes={planResult.routes}
                  selectedRouteId={selectedRoute?.id || ""}
                  onSelectRoute={(id) => {
                    setSelectedRouteId(id);
                    setSelectedCheckpointIdx(null);
                  }}
                />

                <RouteWeatherMap
                  data={planResult}
                  selectedRouteId={selectedRoute?.id || ""}
                  onSelectRoute={(id) => {
                    setSelectedRouteId(id);
                    setSelectedCheckpointIdx(null);
                  }}
                  selectedCheckpointIdx={selectedCheckpointIdx}
                  onSelectCheckpoint={setSelectedCheckpointIdx}
                />

                {selectedRoute && (
                  <CheckpointTable
                    route={selectedRoute}
                    selectedCheckpointIdx={selectedCheckpointIdx}
                    onSelectCheckpoint={setSelectedCheckpointIdx}
                  />
                )}
              </>
            )}
          </div>
        </div>
      </main>

      <RiskRulesModal open={rulesModalOpen} onClose={() => setRulesModalOpen(false)} />
    </div>
  );
}

export default App;
