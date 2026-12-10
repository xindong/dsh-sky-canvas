import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fileFormat } from "../../../shared/asset-format.ts";
import { MAX_ASSET_BYTES } from "../../../shared/schemas/asset.schema.ts";
import { api } from "../../lib/api.ts";

const key = ["sky-canvas", "assets"];
export function useAssets(enabled: boolean) {
  return useQuery({
    queryKey: key,
    enabled,
    queryFn: async () => {
      const res = await api["sky-canvas"].api.assets.$get();
      if (!res.ok) throw new Error(`读取素材失败（${res.status}）`);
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
          if (file.size > MAX_ASSET_BYTES) throw new Error("文件超过 512 MiB");
          const body = new FormData();
          body.set("file", file);
          body.set("kind", fileFormat(file.name, file.type).kind);
          const res = await fetch("/sky-canvas/api/assets", { method: "POST", body });
          if (!res.ok) throw new Error(`导入失败（${res.status}）`);
        } catch (cause) {
          failed.push(`${file.name}：${(cause as Error).message}`);
        }
      }
      await reload();
      if (failed.length) throw new Error(failed.join("；"));
    },
    async remove(assetIds: string[]) {
      const res = await api["sky-canvas"].api.assets.delete.$post({ json: { assetIds } });
      if (!res.ok) throw new Error(`删除失败（${res.status}）`);
      await reload();
      return res.json();
    },
    async place(canvasId: string, assetId: string) {
      const res = await api["sky-canvas"].api.canvases[":canvasId"].assets[":id"].$post({
        param: { canvasId, id: assetId },
        json: {},
      });
      if (!res.ok) throw new Error(`放入画布失败（${res.status}）`);
      await reload();
    },
  };
}
