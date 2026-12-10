import { useMutation } from "@tanstack/react-query";
import { MAX_ASSET_BYTES } from "../../../shared/schemas/asset.schema.ts";
import { translate } from "../../i18n/index.ts";
export function useImportFiles(canvasId?: string) {
  return useMutation({
    mutationFn: async (input: File[] | { files: File[]; at?: { x: number; y: number } }) => {
      const { files, at } = Array.isArray(input) ? { files: input, at: undefined } : input;
      const created: string[] = [];
      if (!canvasId) throw new Error(translate("assets.pickCanvas"));
      const failed: string[] = [];
      for (const [index, file] of files.entries()) {
        try {
          if (file.size > MAX_ASSET_BYTES) throw new Error(translate("assets.tooLarge"));
          const body = new FormData();
          body.set("file", file);
          if (at) {
            body.set("x", String(at.x + index * 40));
            body.set("y", String(at.y + index * 40));
          }
          const response = await fetch(
            "/sky-canvas/api/canvases/" + encodeURIComponent(canvasId) + "/import",
            { method: "POST", body },
          );
          if (!response.ok)
            throw new Error(translate("assets.importFailed", { status: response.status }));
          created.push((await response.json()).node.id);
        } catch (error) {
          failed.push(file.name + "：" + String(error));
        }
      }
      if (failed.length) throw new Error(failed.join("；"));
      return created;
    },
  });
}
