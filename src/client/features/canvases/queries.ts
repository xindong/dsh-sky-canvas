import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { useEffect } from "react";
import { translate } from "../../i18n/index.ts";
import { api } from "../../lib/api.ts";
import { subscribeChanges } from "../../lib/events.ts";
import { useCanvasState } from "./state.ts";
export function useCanvases() {
  const queries = useQueryClient();
  useEffect(
    () =>
      subscribeChanges(
        () => void queries.invalidateQueries({ queryKey: ["sky-canvas", "canvases"] }),
      ),
    [queries],
  );
  return useQuery({
    queryKey: ["sky-canvas", "canvases"],
    refetchInterval: 15_000,
    queryFn: async () => {
      const res = await api["sky-canvas"].api.canvases.$get();
      if (!res.ok) throw new Error(translate("canvas.loadFailed", { status: res.status }));
      return res.json();
    },
  });
}
export function useCreateCanvas() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await api["sky-canvas"].api.canvases.$post({ json: {} });
      if (!res.ok) throw new Error(translate("canvas.createFailed", { status: res.status }));
      return res.json();
    },
    onSuccess: async ({ item }) => {
      queries.setQueryData<
        InferResponseType<(typeof api)["sky-canvas"]["api"]["canvases"]["$get"], 200>
      >(["sky-canvas", "canvases"], (previous) => ({
        items: [item, ...(previous?.items ?? []).filter((old) => old.id !== item.id)],
      }));
      useCanvasState.getState().select(item.id);
      await queries.invalidateQueries({ queryKey: ["sky-canvas", "canvases"] });
    },
  });
}
