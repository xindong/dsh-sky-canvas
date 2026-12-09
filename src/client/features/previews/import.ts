import { useMutation } from "@tanstack/react-query";
import { MAX_ASSET_BYTES } from "../../../shared/schemas/asset.schema.ts";
export function useImportFiles(canvasId?: string) {
  return useMutation({
    mutationFn: async (files: File[]) => {
      if (!canvasId) throw new Error("请先新建画布");
      const failed: string[] = [];
      for (const file of files) {
        try {
          if (file.size > MAX_ASSET_BYTES) throw new Error("文件超过 512 MiB");
          const body = new FormData();
          body.set("file", file);
          const response = await fetch(
            "/sky-canvas/api/canvases/" + encodeURIComponent(canvasId) + "/import",
            { method: "POST", body },
          );
          if (!response.ok) throw new Error("导入失败（" + response.status + "）");
        } catch (error) {
          failed.push(file.name + "：" + String(error));
        }
      }
      if (failed.length) throw new Error(failed.join("；"));
    },
  });
}
