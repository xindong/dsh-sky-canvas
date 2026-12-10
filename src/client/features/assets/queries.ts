import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fileFormat } from "../../../shared/asset-format.ts";
import { MAX_ASSET_BYTES } from "../../../shared/schemas/asset.schema.ts";
import { translate } from "../../i18n/index.ts";
import { api } from "../../lib/api.ts";

const key = ["sky-canvas", "assets"];
export function useAssets(enabled: boolean) {
  return useQuery({
    queryKey: key,
    enabled,
    queryFn: async () => {
      const res = await api["sky-canvas"].api.assets.$get();
      if (!res.ok) throw new Error(translate("assets.loadFailed", { status: res.status }));
      return res.json();
    },
  });
}
export type AssetItem = NonNullable<ReturnType<typeof useAssets>["data"]>["assets"][number];
export function useAssetActions() {
  const queries = useQueryClient();
  const reload = () => queries.invalidateQueries({ queryKey: key });
  return {
    reload,
    async upload(files: File[]) {
      const failed: string[] = [];
      for (const file of files) {
        try {
          if (file.size > MAX_ASSET_BYTES) throw new Error(translate("assets.tooLarge"));
          const body = new FormData();
          body.set("file", file);
          body.set("kind", fileFormat(file.name, file.type).kind);
          const res = await fetch("/sky-canvas/api/assets", { method: "POST", body });
          if (!res.ok) throw new Error(translate("assets.importFailed", { status: res.status }));
        } catch (cause) {
          failed.push(`${file.name}：${(cause as Error).message}`);
        }
      }
      await reload();
      if (failed.length) throw new Error(failed.join("；"));
    },
    async remove(assetIds: string[]) {
      const res = await api["sky-canvas"].api.assets.delete.$post({ json: { assetIds } });
      if (!res.ok) throw new Error(translate("assets.deleteFailed", { status: res.status }));
      await reload();
      return res.json();
    },
    async place(canvasId: string, assetId: string) {
      const res = await api["sky-canvas"].api.canvases[":canvasId"].assets[":id"].$post({
        param: { canvasId, id: assetId },
        json: {},
      });
      if (!res.ok) throw new Error(translate("assets.placeFailed", { status: res.status }));
      await reload();
      return (await res.json()).node.id as string;
    },
  };
}
