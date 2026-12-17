import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { Flame, Layers, Pause, Play, RotateCcw } from "lucide-react";
import type {
  EvaluatedRoute,
  HeatmapFrame,
  HeatmapPoint,
  RiskLevel,
  RoutePlanResponse,
} from "../../types/routing";
import { RISK_CONFIG, ROUTE_COLORS, formatEta } from "../../utils/formatters";
import { RiskBadge } from "../../components/RiskBadge";

type WeatherLayerMode = "risk" | "wind" | "rain" | "snow";

interface RouteWeatherMapProps {
  data: RoutePlanResponse;
  selectedRouteId: string;
  onSelectRoute: (routeId: string) => void;
  selectedCheckpointIdx: number | null;
  onSelectCheckpoint: (idx: number) => void;
}

function getLayerPointStyle(
  pt: HeatmapPoint,
  mode: WeatherLayerMode
): { colorRgb: string; normalizedIntensity: number } {
  if (!pt.forecast_available) {
    return { colorRgb: "100, 116, 139", normalizedIntensity: 0.25 };
  }

  if (mode === "wind") {
    const w = pt.wind_mph ?? 0;
    const norm = Math.min(1, Math.max(0.12, w / 55));
    if (w >= 55) return { colorRgb: "126, 34, 206", normalizedIntensity: 0.95 };
    if (w >= 45) return { colorRgb: "239, 68, 68", normalizedIntensity: 0.85 };
    if (w >= 35) return { colorRgb: "249, 115, 22", normalizedIntensity: 0.7 };
    if (w >= 25) return { colorRgb: "245, 158, 11", normalizedIntensity: 0.52 };
    return { colorRgb: "14, 165, 233", normalizedIntensity: norm };
  }

  if (mode === "rain") {
    const r = pt.rain_in_hr ?? 0;
    const norm = Math.min(1, Math.max(0.1, r / 1.0));
    if (r > 1.0) return { colorRgb: "126, 34, 206", normalizedIntensity: 0.95 };
    if (r >= 0.5) return { colorRgb: "239, 68, 68", normalizedIntensity: 0.85 };
    if (r >= 0.25) return { colorRgb: "249, 115, 22", normalizedIntensity: 0.68 };
    if (r >= 0.1) return { colorRgb: "245, 158, 11", normalizedIntensity: 0.5 };
    return { colorRgb: "56, 189, 248", normalizedIntensity: Math.max(0.12, norm) };
  }

  if (mode === "snow") {
    const s = pt.snow_in_hr ?? 0;
    const norm = Math.min(1, Math.max(0.1, s / 3.0));
    if (s > 3.0) return { colorRgb: "126, 34, 206", normalizedIntensity: 0.95 };
    if (s >= 2.0) return { colorRgb: "239, 68, 68", normalizedIntensity: 0.85 };
    if (s >= 1.0) return { colorRgb: "249, 115, 22", normalizedIntensity: 0.68 };
    if (s >= 0.5) return { colorRgb: "245, 158, 11", normalizedIntensity: 0.5 };
    return { colorRgb: "99, 102, 241", normalizedIntensity: Math.max(0.12, norm) };
  }

  // Combined overall risk mode
  switch (pt.risk_level) {
    case "NO_TRAVEL":
      return { colorRgb: "126, 34, 206", normalizedIntensity: pt.intensity };
    case "SEVERE":
      return { colorRgb: "239, 68, 68", normalizedIntensity: pt.intensity };
    case "HIGH":
      return { colorRgb: "249, 115, 22", normalizedIntensity: pt.intensity };
    case "MODERATE":
      return { colorRgb: "245, 158, 11", normalizedIntensity: pt.intensity };
    case "UNKNOWN":
      return { colorRgb: "100, 116, 139", normalizedIntensity: 0.25 };
    default:
      return {
        colorRgb: pt.intensity > 0.35 ? "245, 158, 11" : "16, 185, 129",
        normalizedIntensity: pt.intensity,
      };
  }
}

class CorridorHeatmapLayer extends L.Layer {
  private canvas: HTMLCanvasElement | null = null;
  private points: HeatmapPoint[] = [];
  private visible = true;
  private layerMode: WeatherLayerMode = "risk";

  setData(points: HeatmapPoint[], visible: boolean, layerMode: WeatherLayerMode) {
    this.points = points;
    this.visible = visible;
    this.layerMode = layerMode;
    this.redraw();
  }

  onAdd(map: L.Map): this {
    const canvas = L.DomUtil.create("canvas", "leaflet-heatmap-layer") as HTMLCanvasElement;
    canvas.style.position = "absolute";
    canvas.style.pointerEvents = "none";
    canvas.style.zIndex = "350";
    this.canvas = canvas;
    map.getPanes().overlayPane.appendChild(canvas);
    map.on("moveend zoomend resize", this.redraw, this);
    this.redraw();
    return this;
  }

  onRemove(map: L.Map): this {
    map.off("moveend zoomend resize", this.redraw, this);
    if (this.canvas && this.canvas.parentNode) {
      this.canvas.parentNode.removeChild(this.canvas);
    }
    this.canvas = null;
    return this;
  }

  private redraw = () => {
    const map = this._map;
    const canvas = this.canvas;
    if (!map || !canvas) return;

    const size = map.getSize();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size.x * dpr;
    canvas.height = size.y * dpr;
    canvas.style.width = `${size.x}px`;
    canvas.style.height = `${size.y}px`;

    const topLeft = map.containerPointToLayerPoint([0, 0]);
    L.DomUtil.setPosition(canvas, topLeft);

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.x, size.y);

    if (!this.visible || this.points.length === 0) return;

    const zoom = map.getZoom();
    const radius = Math.max(18, Math.min(54, zoom * 4.2));

    for (const pt of this.points) {
      const containerPt = map.latLngToContainerPoint([pt.lat, pt.lon]);
      if (
        containerPt.x < -radius ||
        containerPt.y < -radius ||
        containerPt.x > size.x + radius ||
        containerPt.y > size.y + radius
      ) {
        continue;
      }

      const { colorRgb, normalizedIntensity } = getLayerPointStyle(pt, this.layerMode);
      const grad = ctx.createRadialGradient(
        containerPt.x,
        containerPt.y,
        2,
        containerPt.x,
        containerPt.y,
        radius
      );
      const coreAlpha = Math.min(0.75, 0.28 + normalizedIntensity * 0.45);
      grad.addColorStop(0, `rgba(${colorRgb}, ${coreAlpha})`);
      grad.addColorStop(0.55, `rgba(${colorRgb}, ${coreAlpha * 0.45})`);
      grad.addColorStop(1, `rgba(${colorRgb}, 0)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(containerPt.x, containerPt.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  };
}

function buildCheckpointPopupHtml(
  route: EvaluatedRoute,
  cp: EvaluatedRoute["checkpoints"][number]
): string {
  const cfg = RISK_CONFIG[cp.risk_level] ?? RISK_CONFIG.UNKNOWN;
  const wind = cp.weather.wind_mph !== null ? `${cp.weather.wind_mph.toFixed(1)} mph` : "N/A";
  const rain = cp.weather.rain_in_hr !== null ? `${cp.weather.rain_in_hr.toFixed(2)} in/hr` : "N/A";
  const snow =
    cp.weather.snow_in_hr !== null
      ? `${cp.weather.snow_in_hr.toFixed(2)} in/hr${cp.weather.estimated_snow_from_liquid ? " (Est.)" : ""}`
      : "N/A";
  const temp =
    cp.weather.temperature_f !== null ? `${cp.weather.temperature_f.toFixed(0)} °F` : "N/A";
  const srcLabel = cp.weather.forecast_available
    ? `${cp.weather.provider || "live"}${cp.weather.estimated_snow_from_liquid ? " (10:1 snow est.)" : ""}`
    : "Unavailable";

  return `
    <div style="min-width: 230px; font-size: 12px; color: #0f172a;">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:6px;">
        <strong>Checkpoint #${cp.index} (${cp.distance_miles.toFixed(1)} mi)</strong>
        <span style="padding:2px 8px; border-radius:9999px; font-size:11px; font-weight:600; background:${cfg.color}20; color:${cfg.color}; border:1px solid ${cfg.color}50;">
          ${cfg.label}
        </span>
      </div>
      <div style="color:#475569; margin-bottom:6px;">
        <div><strong>Route:</strong> ${route.name}</div>
        <div><strong>ETA:</strong> ${formatEta(cp.eta_iso)}</div>
        <div><strong>Source:</strong> ${srcLabel}</div>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:4px; background:#f8fafc; padding:6px; border-radius:6px; margin-bottom:6px;">
        <div>Wind: <strong>${wind}</strong></div>
        <div>Temp: <strong>${temp}</strong></div>
        <div>Rain: <strong>${rain}</strong></div>
        <div>Snow: <strong>${snow}</strong></div>
      </div>
      <div style="font-size:11px; color:#334155; line-height:1.4;">${cp.risk_explanation}</div>
    </div>
  `;
}

export function RouteWeatherMap({
  data,
  selectedRouteId,
  onSelectRoute,
  selectedCheckpointIdx,
  onSelectCheckpoint,
}: RouteWeatherMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const heatmapLayerRef = useRef<CorridorHeatmapLayer | null>(null);
  const checkpointMarkersByIdxRef = useRef<Map<number, L.CircleMarker>>(new Map());

  const [hourOffset, setHourOffset] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [heatmapSelectedOnly, setHeatmapSelectedOnly] = useState(false);
  const [layerMode, setLayerMode] = useState<WeatherLayerMode>("risk");

  const frames = data.heatmap_timeline.frames;
  const activeFrame: HeatmapFrame | undefined = frames[hourOffset] ?? frames[0];

  useEffect(() => {
    setHourOffset(0);
    setIsPlaying(false);
  }, [data.metadata.generated_at_utc]);

  useEffect(() => {
    if (!isPlaying || frames.length === 0) return;
    const timer = window.setInterval(() => {
      setHourOffset((prev) => (prev >= frames.length - 1 ? 0 : prev + 1));
    }, 450);
    return () => window.clearInterval(timer);
  }, [isPlaying, frames.length]);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [39.5, -98.35],
      zoom: 4,
      zoomControl: true,
      preferCanvas: true,
    });

    const osmTiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; <a href=\"https://www.openstreetmap.org/copyright\">OpenStreetMap contributors</a>",
      maxZoom: 19,
      keepBuffer: 4,
    }).addTo(map);
    let fallbackAdded = false;
    osmTiles.on("tileerror", () => {
      if (fallbackAdded) return;
      fallbackAdded = true;
      L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
        attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
        maxZoom: 18,
      }).addTo(map);
    });

    const routeGroup = L.layerGroup().addTo(map);
    const heatLayer = new CorridorHeatmapLayer().addTo(map);
    const markerGroup = L.layerGroup().addTo(map);

    mapRef.current = map;
    routeLayerRef.current = routeGroup;
    heatmapLayerRef.current = heatLayer;
    markerLayerRef.current = markerGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      routeLayerRef.current = null;
      heatmapLayerRef.current = null;
      markerLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const routeGroup = routeLayerRef.current;
    const markerGroup = markerLayerRef.current;
    if (!map || !routeGroup || !markerGroup) return;

    routeGroup.clearLayers();
    markerGroup.clearLayers();
    checkpointMarkersByIdxRef.current.clear();

    const ordered = [
      ...data.routes.filter((r) => r.id !== selectedRouteId),
      ...data.routes.filter((r) => r.id === selectedRouteId),
    ];

    ordered.forEach((route) => {
      const originalIdx = data.routes.findIndex((r) => r.id === route.id);
      const color = ROUTE_COLORS[(originalIdx >= 0 ? originalIdx : 0) % ROUTE_COLORS.length];
      const isSelected = route.id === selectedRouteId;

      if (route.geometry.length > 0) {
        if (isSelected) {
          L.polyline(route.geometry, {
            color: "#ffffff",
            weight: 9,
            opacity: 0.9,
          }).addTo(routeGroup);
        }

        const line = L.polyline(route.geometry, {
          color,
          weight: isSelected ? 5 : 3.5,
          opacity: isSelected ? 0.95 : 0.5,
          dashArray: isSelected ? undefined : "7 6",
        }).addTo(routeGroup);

        line.on("click", () => onSelectRoute(route.id));
        line.bindTooltip(
          `${route.name} • ${route.distance_miles.toFixed(1)} mi • ${Math.round(route.duration_minutes)} min`,
          { sticky: true }
        );
      }
    });

    const originIcon = L.divIcon({
      className: "custom-endpoint-pin",
      html: `<div style="background:#0B323A;color:#fff;width:26px;height:26px;border-radius:9999px;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);">O</div>`,
      iconSize: [26, 26],
      iconAnchor: [13, 13],
    });
    const destIcon = L.divIcon({
      className: "custom-endpoint-pin",
      html: `<div style="background:#E11D48;color:#fff;width:26px;height:26px;border-radius:9999px;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);">D</div>`,
      iconSize: [26, 26],
      iconAnchor: [13, 13],
    });

    L.marker([data.origin.lat, data.origin.lon], { icon: originIcon })
      .bindPopup(`<strong>Origin</strong><br/>${data.origin.display_name}`)
      .addTo(markerGroup);
    L.marker([data.destination.lat, data.destination.lon], { icon: destIcon })
      .bindPopup(`<strong>Destination</strong><br/>${data.destination.display_name}`)
      .addTo(markerGroup);

    const selectedRoute =
      data.routes.find((r) => r.id === selectedRouteId) ?? data.routes[0];
    if (selectedRoute) {
      selectedRoute.checkpoints.forEach((cp) => {
        const cfg = RISK_CONFIG[cp.risk_level] ?? RISK_CONFIG.UNKNOWN;
        const isCurrent = selectedCheckpointIdx === cp.index;
        const marker = L.circleMarker([cp.lat, cp.lon], {
          radius: isCurrent ? 9 : cp.risk_level === "LOW" ? 5.5 : 7,
          color: "#ffffff",
          weight: isCurrent ? 2.5 : 1.5,
          fillColor: cfg.color,
          fillOpacity: 0.95,
        }).addTo(markerGroup);

        marker.bindPopup(buildCheckpointPopupHtml(selectedRoute, cp));
        marker.on("click", () => onSelectCheckpoint(cp.index));
        checkpointMarkersByIdxRef.current.set(cp.index, marker);
      });
    }

  }, [data, selectedRouteId, selectedCheckpointIdx, onSelectRoute, onSelectCheckpoint]);

  useEffect(() => {
    const map = mapRef.current;
    const route = data.routes.find((item) => item.id === selectedRouteId) ?? data.routes[0];
    if (!map || !route) return;

    const bounds = L.latLngBounds(route.geometry);
    if (!bounds.isValid()) {
      route.checkpoints.forEach((cp) => bounds.extend([cp.lat, cp.lon]));
    }
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 11, animate: true });
    }
  }, [data.metadata.generated_at_utc, data.routes, selectedRouteId]);

  useEffect(() => {
    if (selectedCheckpointIdx === null) return;
    const marker = checkpointMarkersByIdxRef.current.get(selectedCheckpointIdx);
    if (marker && mapRef.current) {
      marker.openPopup();
    }
  }, [selectedCheckpointIdx]);

  const filteredHeatmapPoints = useMemo(() => {
    if (!activeFrame) return [];
    if (!heatmapSelectedOnly) return activeFrame.points;
    return activeFrame.points.filter((pt) => pt.route_ids.includes(selectedRouteId));
  }, [activeFrame, heatmapSelectedOnly, selectedRouteId]);

  useEffect(() => {
    heatmapLayerRef.current?.setData(filteredHeatmapPoints, showHeatmap, layerMode);
  }, [filteredHeatmapPoints, showHeatmap, layerMode]);

  const frameStats = useMemo(() => {
    if (filteredHeatmapPoints.length === 0) {
      return {
        maxWind: null as number | null,
        maxRain: null as number | null,
        maxSnow: null as number | null,
      };
    }
    let maxWind: number | null = null;
    let maxRain: number | null = null;
    let maxSnow: number | null = null;
    for (const pt of filteredHeatmapPoints) {
      if (pt.wind_mph !== null && (maxWind === null || pt.wind_mph > maxWind)) {
        maxWind = pt.wind_mph;
      }
      if (pt.rain_in_hr !== null && (maxRain === null || pt.rain_in_hr > maxRain)) {
        maxRain = pt.rain_in_hr;
      }
      if (pt.snow_in_hr !== null && (maxSnow === null || pt.snow_in_hr > maxSnow)) {
        maxSnow = pt.snow_in_hr;
      }
    }
    return { maxWind, maxRain, maxSnow };
  }, [filteredHeatmapPoints]);

  const legendItems = layerMode === "wind"
    ? [
        { label: "<25 mph", color: "#0ea5e9" },
        { label: "25–<35", color: "#f59e0b" },
        { label: "35–<45", color: "#f97316" },
        { label: "45–<55", color: "#ef4444" },
        { label: "≥55", color: "#7e22ce" },
        { label: "Unknown", color: RISK_CONFIG.UNKNOWN.color },
      ]
    : layerMode === "rain"
    ? [
        { label: "<0.10 in/hr", color: "#38bdf8" },
        { label: "0.10–<0.25", color: "#f59e0b" },
        { label: "0.25–<0.50", color: "#f97316" },
        { label: "0.50–1.00", color: "#ef4444" },
        { label: ">1.00", color: "#7e22ce" },
        { label: "Unknown", color: RISK_CONFIG.UNKNOWN.color },
      ]
    : layerMode === "snow"
    ? [
        { label: "<0.5 in/hr", color: "#6366f1" },
        { label: "0.5–<1.0", color: "#f59e0b" },
        { label: "1.0–<2.0", color: "#f97316" },
        { label: "2.0–3.0", color: "#ef4444" },
        { label: ">3.0", color: "#7e22ce" },
        { label: "Unknown", color: RISK_CONFIG.UNKNOWN.color },
      ]
    : (["LOW", "MODERATE", "HIGH", "SEVERE", "NO_TRAVEL", "UNKNOWN"] as RiskLevel[]).map(
        (level) => ({ label: RISK_CONFIG[level].label, color: RISK_CONFIG[level].color })
      );

  return (
    <section
      aria-label="Interactive route map and 48-hour weather heatmap"
      className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden"
    >
      {/* Top toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Live route map <span className="font-normal text-slate-500">· {data.routes.find((route) => route.id === selectedRouteId)?.name}</span>
          </h3>
          <p className="text-xs text-slate-500">Select a route or checkpoint to inspect its forecast risk.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Weather Layer Mode Switcher */}
          <div
            className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs"
            role="group"
            aria-label="Weather heatmap layer"
          >
            {(
              [
                { key: "risk", label: "Overall Risk" },
                { key: "wind", label: "Wind" },
                { key: "rain", label: "Rain" },
                { key: "snow", label: "Snow" },
              ] as { key: WeatherLayerMode; label: string }[]
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                disabled={!showHeatmap}
                onClick={() => setLayerMode(opt.key)}
                className={`rounded-md px-2 py-1 font-medium transition disabled:opacity-50 ${
                  layerMode === opt.key
                    ? "bg-white text-spotter-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowHeatmap((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              showHeatmap
                ? "border-spotter-700 bg-spotter-50 text-spotter-900"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            <span>Heatmap {showHeatmap ? "On" : "Off"}</span>
          </button>

          <button
            type="button"
            onClick={() => setHeatmapSelectedOnly((v) => !v)}
            disabled={!showHeatmap}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
              heatmapSelectedOnly
                ? "border-spotter-700 bg-spotter-50 text-spotter-900"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>{heatmapSelectedOnly ? "Selected Route Only" : "All Corridors"}</span>
          </button>
        </div>
      </div>

      {/* Map canvas */}
      <div className="relative h-[400px] sm:h-[480px] w-full">
        <div ref={mapContainerRef} className="h-full w-full" />

        {/* Floating Risk Legend */}
        <div className="pointer-events-auto absolute bottom-3 left-3 z-[400] max-w-[calc(100%-24px)] rounded-lg border border-slate-200/90 bg-white/95 px-3 py-2 shadow-md backdrop-blur-sm">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            {layerMode === "wind"
              ? "Wind speed · mph"
              : layerMode === "rain"
              ? "Rain rate · in/hr"
              : layerMode === "snow"
              ? "Snow rate · in/hr"
              : "Weather Risk Legend"}
          </div>
          <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-[10px] sm:text-[11px] text-slate-700">
            {legendItems.map((item) => (
                <span key={item.label} className="inline-flex items-center gap-1">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  <span>{item.label}</span>
                </span>
              ))}
          </div>
        </div>
      </div>

      {/* 0-48 Hour Forecast Slider Panel */}
      <div className="border-t border-slate-200 bg-slate-50/90 px-4 py-3.5 sm:px-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              aria-label={isPlaying ? "Pause forecast timeline" : "Play forecast timeline"}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-800 shadow-sm transition hover:bg-slate-100"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setHourOffset(0);
              }}
              aria-label="Reset forecast slider to departure hour"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 shadow-sm transition hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-900 tabular-nums">
                  +{hourOffset}h Forecast
                </span>
                {activeFrame && <RiskBadge level={activeFrame.peak_risk} />}
              </div>
              <p className="text-[11px] text-slate-500 tabular-nums">
                {activeFrame ? formatEta(activeFrame.timestamp_utc) : "—"} (
                {activeFrame?.timestamp_utc.slice(11, 16) ?? "--:--"}Z)
              </p>
            </div>
          </div>

          <div className="flex-1 lg:px-4">
            <input
              type="range"
              min={0}
              max={Math.max(0, frames.length - 1)}
              step={1}
              value={hourOffset}
              onChange={(e) => {
                setIsPlaying(false);
                setHourOffset(Number(e.target.value));
              }}
              aria-label="48-hour forecast slider"
              className="forecast-slider w-full cursor-pointer"
            />
            <div className="mt-1 flex justify-between text-[10px] font-medium text-slate-500 tabular-nums">
              {[0, 12, 24, 36, 48].map((tick) => (
                <button
                  key={tick}
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setHourOffset(Math.min(tick, Math.max(0, frames.length - 1)));
                  }}
                  className={`hover:text-spotter-800 ${
                    hourOffset === tick ? "font-bold text-spotter-900" : ""
                  }`}
                >
                  +{tick}h
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex shrink-0 items-center gap-2 text-xs text-slate-700 tabular-nums">
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <span className="block text-[10px] text-slate-500">Max Wind</span>
              <span className="font-semibold">
                {frameStats.maxWind !== null ? `${frameStats.maxWind.toFixed(1)} mph` : "N/A"}
              </span>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <span className="block text-[10px] text-slate-500">Max Rain</span>
              <span className="font-semibold">
                {frameStats.maxRain !== null ? `${frameStats.maxRain.toFixed(2)} in/hr` : "N/A"}
              </span>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <span className="block text-[10px] text-slate-500">Max Snow</span>
              <span className="font-semibold">
                {frameStats.maxSnow !== null ? `${frameStats.maxSnow.toFixed(2)} in/hr` : "N/A"}
              </span>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <span className="block text-[10px] text-slate-500">Forecast Pts</span>
              <span className="font-semibold">
                {activeFrame ? `${activeFrame.available_points}/${activeFrame.total_points}` : "0"}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
