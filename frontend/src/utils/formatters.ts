import type { RiskLevel } from "../types/routing";

export const RISK_CONFIG: Record<
  RiskLevel,
  {
    label: string;
    color: string;
    bgClass: string;
    textClass: string;
    borderClass: string;
    dotClass: string;
  }
> = {
  LOW: {
    label: "Low",
    color: "#10b981",
    bgClass: "bg-emerald-50",
    textClass: "text-emerald-700",
    borderClass: "border-emerald-200",
    dotClass: "bg-emerald-500",
  },
  MODERATE: {
    label: "Moderate",
    color: "#f59e0b",
    bgClass: "bg-amber-50",
    textClass: "text-amber-800",
    borderClass: "border-amber-200",
    dotClass: "bg-amber-500",
  },
  HIGH: {
    label: "High",
    color: "#f97316",
    bgClass: "bg-orange-50",
    textClass: "text-orange-800",
    borderClass: "border-orange-200",
    dotClass: "bg-orange-500",
  },
  SEVERE: {
    label: "Severe",
    color: "#ef4444",
    bgClass: "bg-red-50",
    textClass: "text-red-700",
    borderClass: "border-red-200",
    dotClass: "bg-red-500",
  },
  NO_TRAVEL: {
    label: "No Travel",
    color: "#7e22ce",
    bgClass: "bg-purple-50",
    textClass: "text-purple-800",
    borderClass: "border-purple-300",
    dotClass: "bg-purple-700",
  },
  UNKNOWN: {
    label: "Unknown",
    color: "#64748b",
    bgClass: "bg-slate-100",
    textClass: "text-slate-700",
    borderClass: "border-slate-300",
    dotClass: "bg-slate-500",
  },
};

export const ROUTE_COLORS = ["#0B6E82", "#D97706", "#4F46E5"];

export function formatDuration(minutes: number): string {
  const rounded = Math.max(0, Math.round(minutes));
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

export function formatEta(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatMiles(miles: number): string {
  return `${miles.toFixed(1)} mi`;
}

export function formatLoad(lb: number): string {
  return `${lb.toLocaleString()} lb`;
}
