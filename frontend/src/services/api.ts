import type { RouteHistoryItem, RoutePlanInput, RoutePlanResponse } from "../types/routing";

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api"
).replace(/\/+$/, "");

export class ApiError extends Error {
  status: number;
  details?: Record<string, unknown>;

  constructor(message: string, status: number, details?: Record<string, unknown>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers || {}),
      },
    });
    const text = await response.text();
    const data = text ? JSON.parse(text) : {};
    if (!response.ok) {
      throw new ApiError(
        data.error || `Request failed (${response.status})`,
        response.status,
        data.details
      );
    }
    return data as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiError("Request timed out while contacting routing/weather services.", 504);
    }
    throw new ApiError(
      err instanceof Error ? err.message : "Network error communicating with backend API.",
      0
    );
  } finally {
    window.clearTimeout(timer);
  }
}

export function planRoutes(input: RoutePlanInput): Promise<RoutePlanResponse> {
  return requestJson<RoutePlanResponse>("/routes/plan/", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function fetchRouteHistory(): Promise<RouteHistoryItem[]> {
  const data = await requestJson<{ history: RouteHistoryItem[] }>("/routes/history/");
  return data.history || [];
}

export function fetchRouteDetail(id: number): Promise<RoutePlanResponse> {
  return requestJson<RoutePlanResponse>(`/routes/${id}/`);
}

export function checkHealth(): Promise<{ status: string; database: string }> {
  return requestJson<{ status: string; database: string }>("/health/");
}
