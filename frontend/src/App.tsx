import { useEffect, useState } from "react";
import { AlertCircle, ArrowRight, CloudSun, ShieldCheck } from "lucide-react";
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

      <main className="mx-auto w-full max-w-[1560px] flex-1 px-4 py-6 sm:px-6 lg:py-8">
        <section className="mb-6 flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
          <div>
            <p className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-spotter-700">
              <CloudSun className="h-4 w-4" /> Weather-aware dispatch
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
              Find the Safest Route for Every Delivery
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-600">
              Compare real road routes using forecast conditions at arrival time and your truck&apos;s load.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRulesModalOpen(true)}
            className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold text-spotter-800 transition hover:text-spotter-600"
          >
            How route safety works <ArrowRight className="h-4 w-4" />
          </button>
        </section>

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
              <div className="flex min-h-[420px] flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="p-7 sm:p-9">
                  <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
                    <ShieldCheck className="h-4 w-4" /> Safety-first route planning
                  </span>
                  <h2 className="mt-5 max-w-xl text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                    Know what the road and weather look like before dispatch.
                  </h2>
                  <p className="mt-3 max-w-lg text-sm leading-6 text-slate-600">
                    Enter a trip to compare up to three highway routes, inspect forecast checkpoints, and see which corridor best fits your load.
                  </p>
                  <div className="mt-7 flex flex-wrap gap-2 text-xs font-medium text-slate-700">
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5">Live road geometry</span>
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5">Arrival-time weather</span>
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5">Load-aware risk</span>
                  </div>
                </div>
                <div className="relative h-32 overflow-hidden bg-gradient-to-br from-spotter-950 via-spotter-800 to-cyan-700 sm:h-40">
                  <div className="absolute -right-10 -top-20 h-56 w-56 rounded-full border border-white/15" />
                  <div className="absolute -right-2 -top-12 h-40 w-40 rounded-full border border-white/20" />
                  <div className="absolute bottom-7 left-8 right-8 h-px rotate-[-8deg] bg-cyan-200/70" />
                  <div className="absolute bottom-9 left-[24%] h-3 w-3 rounded-full border-2 border-white bg-emerald-400 shadow-[0_0_20px_rgba(52,211,153,0.8)]" />
                  <div className="absolute bottom-5 right-[22%] h-3 w-3 rounded-full border-2 border-white bg-rose-400 shadow-[0_0_20px_rgba(251,113,133,0.8)]" />
                  <div className="absolute bottom-3 left-5 text-[10px] font-medium uppercase tracking-[0.18em] text-white/70">Plan a route to get started</div>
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
