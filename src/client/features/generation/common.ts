import { useQuery } from "@tanstack/react-query";
import { create } from "zustand";
import { currentProvider, type Job, type Provider } from "../../../shared/schemas/generation.ts";
import { translate } from "../../i18n/index.ts";
import { api } from "../../lib/api.ts";
import { useSettings } from "../settings/store.ts";

export const en = () => translate("lang.code") === "en";
export const rpc = api["sky-canvas"].api.generation;
export const btn =
  "sky:cursor-pointer sky:rounded-md sky:border-0 sky:bg-muted sky:text-foreground sky:px-3 sky:py-1.5 sky:hover:text-primary sky:disabled:opacity-40";
export const field =
  "sky:min-w-0 sky:rounded-md sky:border sky:border-border sky:bg-surface sky:text-foreground sky:p-2";
export const panel =
  "sky:flex sky:min-h-0 sky:flex-col sky:gap-3 sky:overflow-auto sky:p-4 sky:text-xs";
export const row = "sky:flex sky:flex-wrap sky:items-center sky:gap-2";
export async function read<T>(res: Pick<Response, "ok" | "json">): Promise<T> {
  if (!res.ok) throw Error("generation");
  return res.json();
}
export function useProviders() {
  return useQuery({
    queryKey: ["generation", "providers"],
    select: (rows) => rows.map(currentProvider),
    queryFn: async () => read<Provider[]>(await rpc.providers.$get()),
  });
}
export function status(s: Job["status"]) {
  return (
    {
      submitting: ["生成中", "Generating"],
      running: ["生成中", "Generating"],
      downloading: ["下载中", "Downloading"],
      retry: ["下载失败", "Download failed"],
      unknown: ["结果待核实", "Unknown outcome"],
      failed: ["生成失败", "Failed"],
      succeeded: ["已完成", "Completed"],
      cancelled: ["已取消", "Cancelled"],
    }[s]?.[en() ? 1 : 0] ?? s
  );
}
type Draft = { canvasId: string; at: { x: number; y: number }; sources: string[] };
export const useGeneration = create<{
  draft?: Draft;
  tab: "general" | "send" | "providers" | "history";
}>(() => ({ tab: "general" }));
export function settings(tab: "providers" | "history") {
  useGeneration.setState({ tab });
  useSettings.getState().setOpen(true);
}
