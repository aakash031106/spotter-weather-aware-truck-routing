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

interface RouteWeatherMapProps {
  data: RoutePlanResponse;
  selectedRouteId: string;
  onSelectRoute: (routeId: string) => void;
  selectedCheckpointIdx: number | null;
  onSelectCheckpoint: (idx: number) => void;
}

function intensityToRgba(risk: RiskLevel, intensity: number, alpha: number): string {
  switch (risk) {
    case "NO_TRAVEL":
      return `rgba(126, 34, 206, ${alpha})`;
    case "SEVERE":
      return `rgba(239, 68, 68, ${alpha})`;
    case "HIGH":
      return `rgba(249, 115, 22, ${alpha})`;
    case "MODERATE":
      return `rgba(245, 158, 11, ${alpha})`;
    case "UNKNOWN":
      return `rgba(100, 116, 139, ${alpha * 0.7})`;
    default: {
      if (intensity > 0.35) {
        return `rgba(245, 158, 11, ${alpha * 0.75})`;
      }
      return `rgba(16, 185, 129, ${alpha * 0.65})`;
    }
  }
}

class CorridorHeatmapLayer extends L.Layer {
  private canvas: HTMLCanvasElement | null = null;
  private points: HeatmapPoint[] = [];
  private visible = true;

  setData(points: HeatmapPoint[], visible: boolean) {
    this.points = points;
    this.visible = visible;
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

      const grad = ctx.createRadialGradient(
        containerPt.x,
        containerPt.y,
        2,
        containerPt.x,
        containerPt.y,
        radius
      );
      const coreAlpha = Math.min(0.75, 0.3 + pt.intensity * 0.42);
      grad.addColorStop(0, intensityToRgba(pt.risk_level, pt.intensity, coreAlpha));
      grad.addColorStop(0.55, intensityToRgba(pt.risk_level, pt.intensity, coreAlpha * 0.45));
      grad.addColorStop(1, intensityToRgba(pt.risk_level, pt.intensity, 0));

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
  const snow = cp.weather.snow_in_hr !== null ? `${cp.weather.snow_in_hr.toFixed(2)} in/hr` : "N/A";
  const temp =
    cp.weather.temperature_f !== null ? `${cp.weather.temperature_f.toFixed(0)} °F` : "N/A";

  return `
    <div style="min-width: 220px; font-size: 12px; color: #0f172a;">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:6px;">
        <strong>Checkpoint #${cp.index} (${cp.distance_miles.toFixed(1)} mi)</strong>
        <span style="padding:2px 8px; border-radius:9999px; font-size:11px; font-weight:600; background:${cfg.color}20; color:${cfg.color}; border:1px solid ${cfg.color}50;">
          ${cfg.label}
        </span>
      </div>
      <div style="color:#475569; margin-bottom:6px;">
        <div><strong>Route:</strong> ${route.name}</div>
        <div><strong>ETA:</strong> ${formatEta(cp.eta_iso)}</div>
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
  const lastDatasetKeyRef = useRef<string>("");

  const [hourOffset, setHourOffset] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [heatmapSelectedOnly, setHeatmapSelectedOnly] = useState(false);

  const frames = data.heatmap_timeline.frames;
  const activeFrame: HeatmapFrame | undefined = frames[hourOffset] ?? frames[0];

  // Reset slider when a new route plan is generated
  useEffect(() => {
    setHourOffset(0);
    setIsPlaying(false);
  }, [data.metadata.generated_at_utc]);

  // Play/pause 0..48h animation
  useEffect(() => {
    if (!isPlaying || frames.length === 0) return;
    const timer = window.setInterval(() => {
      setHourOffset((prev) => (prev >= frames.length - 1 ? 0 : prev + 1));
    }, 450);
    return () => window.clearInterval(timer);
  }, [isPlaying, frames.length]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [39.5, -98.35],
      zoom: 4,
      zoomControl: true,
      preferCanvas: true,
    });

    L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
      attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
      maxZoom: 18,
    }).addTo(map);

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

  // Render routes, origin/dest pins, and selected route checkpoints
  useEffect(() => {
    const map = mapRef.current;
    const routeGroup = routeLayerRef.current;
    const markerGroup = markerLayerRef.current;
    if (!map || !routeGroup || !markerGroup) return;

    routeGroup.clearLayers();
    markerGroup.clearLayers();
    checkpointMarkersByIdxRef.current.clear();

    const bounds = L.latLngBounds([]);

    // Draw unselected routes first so selected route renders cleanly on top
    const ordered = [
      ...data.routes.filter((r) => r.id !== selectedRouteId),
      ...data.routes.filter((r) => r.id === selectedRouteId),
    ];

    ordered.forEach((route) => {
      const originalIdx = data.routes.findIndex((r) => r.id === route.id);
      const color = ROUTE_COLORS[(originalIdx >= 0 ? originalIdx : 0) % ROUTE_COLORS.length];
      const isSelected = route.id === selectedRouteId;

      if (route.geometry.length > 0) {
        route.geometry.forEach(([lat, lon]) => bounds.extend([lat, lon]));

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

    // Origin & destination markers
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

    // Checkpoint markers for the selected route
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

    // Fit map bounds only when a new search dataset loads
    const datasetKey = `${data.origin.lat},${data.origin.lon}->${data.destination.lat},${data.destination.lon}:${data.metadata.generated_at_utc}`;
    if (lastDatasetKeyRef.current !== datasetKey && bounds.isValid()) {
      map.fitBounds(bounds, { padding: [36, 36] });
      lastDatasetKeyRef.current = datasetKey;
    }
  }, [data, selectedRouteId, selectedCheckpointIdx, onSelectRoute, onSelectCheckpoint]);

  // Open popup when a checkpoint is selected from table
  useEffect(() => {
    if (selectedCheckpointIdx === null) return;
    const marker = checkpointMarkersByIdxRef.current.get(selectedCheckpointIdx);
    if (marker && mapRef.current) {
      marker.openPopup();
    }
  }, [selectedCheckpointIdx]);

  // Update heatmap canvas whenever slider hour, toggle, or route selection changes
  const filteredHeatmapPoints = useMemo(() => {
    if (!activeFrame) return [];
    if (!heatmapSelectedOnly) return activeFrame.points;
    return activeFrame.points.filter((pt) => pt.route_ids.includes(selectedRouteId));
  }, [activeFrame, heatmapSelectedOnly, selectedRouteId]);

  useEffect(() => {
    heatmapLayerRef.current?.setData(filteredHeatmapPoints, showHeatmap);
  }, [filteredHeatmapPoints, showHeatmap]);

  // Compute live summary stats for the active slider hour
  const frameStats = useMemo(() => {
    if (filteredHeatmapPoints.length === 0) {
      return { maxWind: null as number | null, maxPrecip: null as number | null };
    }
    let maxWind: number | null = null;
    let maxPrecip: number | null = null;
    for (const pt of filteredHeatmapPoints) {
      if (pt.wind_mph !== null && (maxWind === null || pt.wind_mph > maxWind)) {
        maxWind = pt.wind_mph;
      }
      const p = (pt.rain_in_hr ?? 0) + (pt.snow_in_hr ?? 0);
      if (pt.rain_in_hr !== null || pt.snow_in_hr !== null) {
        if (maxPrecip === null || p > maxPrecip) maxPrecip = p;
      }
    }
    return { maxWind, maxPrecip };
  }, [filteredHeatmapPoints]);

  return (
    <section
      aria-label="Interactive route map and 48-hour weather heatmap"
      className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden"
    >
      {/* Top toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Interactive Corridor Map &amp; 48-Hour Weather Heatmap
          </h3>
          <p className="text-xs text-slate-500">
            Click any route line or checkpoint pin to inspect ETA weather risk
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
      <div className="relative h-[420px] sm:h-[480px] w-full">
        <div ref={mapContainerRef} className="h-full w-full" />

        {/* Floating Risk Legend */}
        <div className="pointer-events-auto absolute bottom-3 left-3 z-[400] rounded-lg border border-slate-200/90 bg-white/95 px-3 py-2 shadow-md backdrop-blur-sm">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Weather Risk Legend
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-700">
            {(["LOW", "MODERATE", "HIGH", "SEVERE", "NO_TRAVEL", "UNKNOWN"] as RiskLevel[]).map(
              (lvl) => (
                <span key={lvl} className="inline-flex items-center gap-1">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: RISK_CONFIG[lvl].color }}
                  />
                  <span>{RISK_CONFIG[lvl].label}</span>
                </span>
              )
            )}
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

          <div className="flex shrink-0 items-center gap-3 text-xs text-slate-700 tabular-nums">
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <span className="block text-[10px] text-slate-500">Peak Corridor Wind</span>
              <span className="font-semibold">
                {frameStats.maxWind !== null ? `${frameStats.maxWind.toFixed(1)} mph` : "N/A"}
              </span>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <span className="block text-[10px] text-slate-500">Peak Precip Rate</span>
              <span className="font-semibold">
                {frameStats.maxPrecip !== null ? `${frameStats.maxPrecip.toFixed(2)} in/hr` : "N/A"}
              </span>
            </div>
            <div className="hidden rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 sm:block">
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
