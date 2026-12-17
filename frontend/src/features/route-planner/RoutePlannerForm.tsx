import { useForm } from "react-hook-form";
import { Calendar, Clock, History, Loader2, MapPin, Navigation, Scale, Sparkles } from "lucide-react";
import type { CheckpointSpacing, RouteHistoryItem, RoutePlanInput } from "../../types/routing";
import { formatLoad } from "../../utils/formatters";

interface FormValues {
  origin: string;
  destination: string;
  departureDate: string;
  departureTime: string;
  loadWeightLb: number;
  checkpointSpacingMiles: CheckpointSpacing;
}

interface RoutePlannerFormProps {
  onSubmitPlan: (payload: RoutePlanInput) => void;
  isLoading: boolean;
  history: RouteHistoryItem[];
  onSelectHistory: (id: number) => void;
}

const PRESET_CORRIDORS = [
  { label: "Chicago → Detroit", origin: "Chicago, IL", destination: "Detroit, MI", weight: 42000 },
  { label: "Denver → Cheyenne", origin: "Denver, CO", destination: "Cheyenne, WY", weight: 36000 },
  { label: "Minneapolis → Fargo", origin: "Minneapolis, MN", destination: "Fargo, ND", weight: 46000 },
];

function getDefaultDateTime(): { date: string; time: string } {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:00`,
  };
}

export function RoutePlannerForm({
  onSubmitPlan,
  isLoading,
  history,
  onSelectHistory,
}: RoutePlannerFormProps) {
  const defaults = getDefaultDateTime();
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<FormValues>({
    defaultValues: {
      origin: "Chicago, IL",
      destination: "Detroit, MI",
      departureDate: defaults.date,
      departureTime: defaults.time,
      loadWeightLb: 42000,
      checkpointSpacingMiles: 25,
    },
  });

  const spacing = watch("checkpointSpacingMiles");
  const currentWeight = watch("loadWeightLb");

  const onFormSubmit = (values: FormValues) => {
    const localDateTime = new Date(`${values.departureDate}T${values.departureTime}:00`);
    const isoUtc = Number.isNaN(localDateTime.getTime())
      ? new Date().toISOString()
      : localDateTime.toISOString();

    onSubmitPlan({
      origin: values.origin.trim(),
      destination: values.destination.trim(),
      departure_time: isoUtc,
      load_weight_lb: Number(values.loadWeightLb),
      checkpoint_spacing_miles: Number(values.checkpointSpacingMiles) as CheckpointSpacing,
    });
  };

  const applyPreset = (preset: (typeof PRESET_CORRIDORS)[number]) => {
    setValue("origin", preset.origin, { shouldValidate: true });
    setValue("destination", preset.destination, { shouldValidate: true });
    setValue("loadWeightLb", preset.weight, { shouldValidate: true });
  };

  return (
    <aside className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Route &amp; Load Parameters</h2>
            <p className="text-xs text-slate-500">
              Evaluate 3 real corridors against ETA weather
            </p>
          </div>
          <Sparkles className="h-4 w-4 text-spotter-600" />
        </div>

        <div className="mb-4 flex flex-wrap gap-1.5">
          {PRESET_CORRIDORS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              disabled={isLoading}
              onClick={() => applyPreset(preset)}
              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 transition hover:border-spotter-500 hover:bg-spotter-50 hover:text-spotter-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit(onFormSubmit)} className="space-y-3.5" noValidate>
          <div>
            <label htmlFor="origin" className="mb-1 block text-xs font-medium text-slate-700">
              Origin
            </label>
            <div className="relative">
              <MapPin className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                id="origin"
                type="text"
                placeholder="City, State or lat, lon"
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-spotter-600 focus:outline-none focus:ring-2 focus:ring-spotter-500/20"
                {...register("origin", {
                  required: "Origin is required",
                  minLength: { value: 2, message: "Enter at least 2 characters" },
                })}
              />
            </div>
            {errors.origin && (
              <p className="mt-1 text-xs text-red-600" role="alert">
                {errors.origin.message}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="destination" className="mb-1 block text-xs font-medium text-slate-700">
              Destination
            </label>
            <div className="relative">
              <Navigation className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                id="destination"
                type="text"
                placeholder="City, State or lat, lon"
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-spotter-600 focus:outline-none focus:ring-2 focus:ring-spotter-500/20"
                {...register("destination", {
                  required: "Destination is required",
                  minLength: { value: 2, message: "Enter at least 2 characters" },
                  validate: (val, all) =>
                    val.trim().toLowerCase() !== all.origin.trim().toLowerCase() ||
                    "Destination must differ from origin",
                })}
              />
            </div>
            {errors.destination && (
              <p className="mt-1 text-xs text-red-600" role="alert">
                {errors.destination.message}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="departureDate"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Departure Date
              </label>
              <div className="relative">
                <Calendar className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="departureDate"
                  type="date"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-2 text-xs text-slate-900 focus:border-spotter-600 focus:outline-none focus:ring-2 focus:ring-spotter-500/20"
                  {...register("departureDate", { required: "Date is required" })}
                />
              </div>
              {errors.departureDate && (
                <p className="mt-1 text-xs text-red-600" role="alert">
                  {errors.departureDate.message}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="departureTime"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Departure Time
              </label>
              <div className="relative">
                <Clock className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="departureTime"
                  type="time"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-2 text-xs text-slate-900 focus:border-spotter-600 focus:outline-none focus:ring-2 focus:ring-spotter-500/20"
                  {...register("departureTime", { required: "Time is required" })}
                />
              </div>
              {errors.departureTime && (
                <p className="mt-1 text-xs text-red-600" role="alert">
                  {errors.departureTime.message}
                </p>
              )}
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label htmlFor="loadWeightLb" className="text-xs font-medium text-slate-700">
                Truck Load Weight (lb)
              </label>
              <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                {Number(currentWeight) > 40000
                  ? ">40k lb Severe wind rule"
                  : Number(currentWeight) > 30000
                  ? ">30k lb No-Travel wind rule"
                  : "Standard load"}
              </span>
            </div>
            <div className="relative">
              <Scale className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                id="loadWeightLb"
                type="number"
                min={0}
                max={200000}
                step={500}
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm tabular-nums text-slate-900 focus:border-spotter-600 focus:outline-none focus:ring-2 focus:ring-spotter-500/20"
                {...register("loadWeightLb", {
                  required: "Load weight is required",
                  valueAsNumber: true,
                  min: { value: 0, message: "Load weight cannot be negative" },
                  max: { value: 200000, message: "Maximum 200,000 lb" },
                })}
              />
            </div>
            {errors.loadWeightLb && (
              <p className="mt-1 text-xs text-red-600" role="alert">
                {errors.loadWeightLb.message}
              </p>
            )}
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-700">
              Checkpoint Weather Sampling Interval
            </span>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Checkpoint spacing">
              {([10, 25, 50] as CheckpointSpacing[]).map((val) => {
                const active = Number(spacing) === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() =>
                      setValue("checkpointSpacingMiles", val, { shouldValidate: true })
                    }
                    className={`rounded-lg border py-2 text-xs font-semibold transition ${
                      active
                        ? "border-spotter-800 bg-spotter-900 text-white shadow-sm"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {val} mi
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-spotter-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-spotter-800 focus:outline-none focus:ring-2 focus:ring-spotter-600 focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{isLoading ? "Analyzing Routes & Forecasts..." : "Analyze Safest Routes"}</span>
          </button>
        </form>
      </div>

      {history.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <History className="h-3.5 w-3.5" />
            <span>Recent Dispatches</span>
          </div>
          <div className="space-y-1.5">
            {history.slice(0, 5).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectHistory(item.id)}
                className="w-full rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2 text-left transition hover:border-spotter-400 hover:bg-spotter-50/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-slate-800">
                    {item.origin_query} → {item.destination_query}
                  </span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      item.all_routes_unsafe
                        ? "bg-purple-100 text-purple-800"
                        : "bg-emerald-100 text-emerald-800"
                    }`}
                  >
                    {item.all_routes_unsafe ? "NO TRAVEL" : `${item.checkpoint_spacing_miles} mi`}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center justify-between text-[11px] text-slate-500">
                  <span>{formatLoad(item.load_weight_lb)}</span>
                  <span className="truncate max-w-[140px]">
                    {item.recommended_route_name || "Unsafe corridors"}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
