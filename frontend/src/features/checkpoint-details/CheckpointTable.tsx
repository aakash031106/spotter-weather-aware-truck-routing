import { useEffect, useState } from "react";
import { AlertTriangle, Filter, ShieldAlert } from "lucide-react";
import type { EvaluatedRoute } from "../../types/routing";
import { RiskBadge } from "../../components/RiskBadge";
import { formatDuration, formatEta, formatMiles } from "../../utils/formatters";

interface CheckpointTableProps {
  route: EvaluatedRoute;
  selectedCheckpointIdx: number | null;
  onSelectCheckpoint: (idx: number) => void;
}

export function CheckpointTable({
  route,
  selectedCheckpointIdx,
  onSelectCheckpoint,
}: CheckpointTableProps) {
  const [elevatedOnly, setElevatedOnly] = useState(false);

  const visibleCheckpoints = elevatedOnly
    ? route.checkpoints.filter((cp) => cp.risk_level !== "LOW")
    : route.checkpoints;

  useEffect(() => {
    setElevatedOnly(false);
  }, [route.id]);

  const s = route.risk_summary;
  const total = Math.max(s.total_distance_miles, 0.1);
  const segments = [
    { label: "Low", miles: s.low_risk_miles, color: "bg-emerald-500" },
    { label: "Moderate", miles: s.moderate_risk_miles, color: "bg-amber-500" },
    { label: "High", miles: s.high_risk_miles, color: "bg-orange-500" },
    { label: "Severe", miles: s.severe_miles, color: "bg-red-500" },
    { label: "No Travel", miles: s.no_travel_miles, color: "bg-purple-700" },
    { label: "Unknown", miles: s.unknown_miles, color: "bg-slate-400" },
  ].filter((seg) => seg.miles > 0);
  const loadWarnings = [...new Set(
    route.checkpoints
      .filter((cp) => cp.load_override_applied && cp.load_override_reason)
      .map((cp) => cp.load_override_reason as string)
  )];

  return (
    <section
      aria-label="Route checkpoint details"
      className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden"
    >
      <div className="border-b border-slate-200 p-4 sm:px-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Route details <span className="font-medium text-slate-500">· {route.name}</span>
            </h3>
            <p className="text-xs text-slate-500">
              {route.checkpoints.length} weather checkpoints · {s.affected_checkpoints} elevated or unassessed ·{" "}
              {s.assessed_coverage_pct.toFixed(0)}% forecast coverage
              {s.unknown_checkpoints > 0 && (
                <span className="text-amber-700 font-medium">
                  {" "}
                  ({s.unknown_checkpoints} missing / {s.unknown_miles.toFixed(1)} mi unknown)
                </span>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setElevatedOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              elevatedOnly
                ? "border-spotter-700 bg-spotter-50 text-spotter-900"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            <span>{elevatedOnly ? "Showing Elevated Risks" : "Filter Elevated Only"}</span>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {[
            { label: "Distance", value: formatMiles(route.distance_miles) },
            { label: "Drive time", value: formatDuration(route.duration_minutes) },
            { label: "Arrival", value: formatEta(route.eta_arrival_utc) },
            { label: "Severe", value: `${s.severe_miles.toFixed(1)} mi` },
            { label: "High", value: `${s.high_risk_miles.toFixed(1)} mi` },
            { label: "Moderate", value: `${s.moderate_risk_miles.toFixed(1)} mi` },
            { label: "Unknown", value: `${s.unknown_miles.toFixed(1)} mi` },
          ].map((item) => (
            <div key={item.label} className="rounded-lg border border-slate-100 bg-slate-50/80 px-2.5 py-2">
              <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-500">{item.label}</span>
              <span className="mt-0.5 block truncate text-xs font-bold tabular-nums text-slate-900" title={item.value}>{item.value}</span>
            </div>
          ))}
        </div>

        {loadWarnings.length > 0 && (
          <details className="mt-3 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-950">
            <summary className="cursor-pointer font-semibold">
              {loadWarnings.length} load-specific safety warning{loadWarnings.length === 1 ? "" : "s"}
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {loadWarnings.map((warning) => <li key={warning}>{warning}</li>)}
            </ul>
          </details>
        )}

        {s.has_incomplete_forecast && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
            <span>
              Incomplete weather coverage: {s.unknown_checkpoints} checkpoint(s) (
              {s.unknown_miles.toFixed(1)} mi) lack forecast data and remain classified as{" "}
              <strong>UNKNOWN</strong>.
            </span>
          </div>
        )}

        {/* Corridor risk mileage distribution bar */}
        <div className="mt-3.5">
          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            {segments.map((seg) => (
              <div
                key={seg.label}
                style={{ width: `${(seg.miles / total) * 100}%` }}
                className={`${seg.color} transition-all`}
                title={`${seg.label}: ${seg.miles.toFixed(1)} mi`}
              />
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-600">
            {segments.map((seg) => (
              <span key={seg.label} className="inline-flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${seg.color}`} />
                <span className="font-medium">{seg.label}:</span>
                <span className="tabular-nums">{seg.miles.toFixed(1)} mi</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-3">CP #</th>
              <th className="px-4 py-3">Distance</th>
              <th className="px-4 py-3">Est. Arrival (ETA)</th>
              <th className="px-4 py-3">Wind</th>
              <th className="px-4 py-3">Rain</th>
              <th className="px-4 py-3">Snow</th>
              <th className="px-4 py-3">Temperature</th>
              <th className="px-4 py-3">Source</th>
              <th className="px-4 py-3">Risk Level</th>
              <th className="px-4 py-3">Risk Explanation</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {visibleCheckpoints.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-8 text-center text-slate-500">
                  No checkpoints match the active filter. All checkpoints on this route are LOW risk.
                </td>
              </tr>
            ) : (
              visibleCheckpoints.map((cp) => {
                const isSelected = selectedCheckpointIdx === cp.index;
                return (
                  <tr
                    key={cp.index}
                    tabIndex={0}
                    aria-label={`Checkpoint ${cp.index}, ${cp.distance_miles.toFixed(1)} miles, ${cp.risk_level} risk`}
                    aria-selected={isSelected}
                    onClick={() => onSelectCheckpoint(cp.index)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onSelectCheckpoint(cp.index);
                      }
                    }}
                    className={`cursor-pointer transition ${
                      isSelected ? "bg-spotter-50/90" : "hover:bg-slate-50/80"
                    }`}
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-900 tabular-nums">
                      #{cp.index}
                      {cp.is_origin && (
                        <span className="ml-1.5 rounded bg-slate-100 px-1 py-0.5 text-[10px] font-medium text-slate-600">
                          Origin
                        </span>
                      )}
                      {cp.is_destination && (
                        <span className="ml-1.5 rounded bg-slate-100 px-1 py-0.5 text-[10px] font-medium text-slate-600">
                          Dest
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-slate-700 tabular-nums">
                      {cp.distance_miles.toFixed(1)} mi
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-700 tabular-nums">
                      <div>{formatEta(cp.eta_iso)}</div>
                      {cp.weather.forecast_timestamp && (
                        <div className="text-[10px] text-slate-400">
                          Slot: {cp.weather.forecast_timestamp.slice(11, 16)}Z
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                      <span className="font-medium text-slate-800">
                        {cp.weather.wind_mph !== null ? `${cp.weather.wind_mph.toFixed(1)} mph` : "—"}
                      </span>
                      {cp.load_override_applied && (
                        <span
                          className="ml-1 inline-flex items-center gap-0.5 rounded bg-amber-100 px-1 py-0.5 text-[10px] font-semibold text-amber-800"
                          title={cp.load_override_reason || "Load weight override"}
                        >
                          <ShieldAlert className="h-2.5 w-2.5" />
                          Load
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-slate-700 tabular-nums">
                      {cp.weather.rain_in_hr !== null ? `${cp.weather.rain_in_hr.toFixed(2)} in/hr` : "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-slate-700 tabular-nums">
                      <span>
                        {cp.weather.snow_in_hr !== null
                          ? `${cp.weather.snow_in_hr.toFixed(2)} in/hr`
                          : "—"}
                      </span>
                      {cp.weather.estimated_snow_from_liquid && (
                        <span
                          className="ml-1 rounded bg-amber-100 px-1 py-0.5 font-sans text-[9px] font-semibold text-amber-900"
                          title="Estimated using a 10:1 snow-to-liquid ratio from MET Norway liquid precipitation"
                        >
                          ESTIMATED
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-slate-700 tabular-nums">
                      {cp.weather.temperature_f !== null
                        ? `${cp.weather.temperature_f.toFixed(0)} °F`
                        : "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-[11px]">
                      {cp.weather.forecast_available ? (
                        <div className="flex flex-col gap-0.5">
                          <span className="font-medium text-slate-700">
                            {cp.weather.provider || "live"}
                          </span>
                          {cp.weather.estimated_snow_from_liquid ? (
                            <span className="text-[10px] text-amber-700">10:1 snow est.</span>
                          ) : (
                            <span className="text-[10px] text-emerald-700">Direct forecast</span>
                          )}
                        </div>
                      ) : (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          UNAVAILABLE
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <RiskBadge level={cp.risk_level} />
                    </td>
                    <td className="min-w-[220px] max-w-xs px-4 py-3 text-slate-600 leading-relaxed">
                      {cp.risk_explanation}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
