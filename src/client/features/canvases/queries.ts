import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api.ts";
import { useCanvasState } from "./state.ts";
export function useCanvases() {
  return useQuery({
    queryKey: ["sky-canvas", "canvases"],
    queryFn: async () => {
      const res = await api["sky-canvas"].api.canvases.$get();
      if (!res.ok) throw new Error(`无法读取画布（${res.status}）`);
      return res.json();
    },
  });
}
export function useCreateCanvas() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await api["sky-canvas"].api.canvases.$post({ json: {} });
      if (!res.ok) throw new Error(`创建画布失败（${res.status}）`);
      return res.json();
    },
    onSuccess: async ({ item }) => {
      useCanvasState.getState().select(item.id);
      await queries.invalidateQueries({ queryKey: ["sky-canvas", "canvases"] });
    },
  });
}
