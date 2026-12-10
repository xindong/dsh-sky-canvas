import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { translate } from "../../i18n/index.ts";
import { api } from "../../lib/api.ts";
import { eventsStatus } from "../../lib/events.ts";
import { useCanvasState } from "./state.ts";
export function useCanvases() {
  return useQuery({
    queryKey: ["sky-canvas", "canvases"],
    // Pushed `canvases` events refresh this; polling is the safety net, fast only when push is down.
    refetchInterval: () => (eventsStatus() === "live" ? 30_000 : 3_000),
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
