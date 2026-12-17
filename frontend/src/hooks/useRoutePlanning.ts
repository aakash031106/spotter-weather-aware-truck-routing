import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  checkHealth,
  fetchRouteDetail,
  fetchRouteHistory,
  planRoutes,
} from "../services/api";
import type { RoutePlanInput } from "../types/routing";

export function useApiHealth() {
  return useQuery({
    queryKey: ["api-health"],
    queryFn: checkHealth,
    refetchInterval: 60000,
    retry: 1,
  });
}

export function useRouteHistory() {
  return useQuery({
    queryKey: ["route-history"],
    queryFn: fetchRouteHistory,
    staleTime: 30000,
  });
}

export function usePlanRoutesMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: RoutePlanInput) => planRoutes(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["route-history"] });
    },
  });
}

export function useLoadSavedRouteMutation() {
  return useMutation({
    mutationFn: (id: number) => fetchRouteDetail(id),
  });
}
