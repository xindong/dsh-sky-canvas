import { useMutation } from "@tanstack/react-query";
import { MAX_ASSET_BYTES } from "../../../shared/schemas/asset.schema.ts";
import { translate } from "../../i18n/index.ts";
/** `onProgress(done, total, name)` fires before each file starts, so a card can show real progress. */
export interface ImportInput {
  files: File[];
  at?: { x: number; y: number };
  onProgress?: (done: number, total: number, name: string) => void;
}
export function useImportFiles(canvasId?: string) {
  return useMutation({
    mutationFn: async (input: File[] | ImportInput) => {
      const { files, at, onProgress } = Array.isArray(input)
        ? { files: input, at: undefined, onProgress: undefined }
        : input;
      const created: string[] = [];
      if (!canvasId) throw new Error(translate("assets.pickCanvas"));
      const failed: string[] = [];
      for (const [index, file] of files.entries()) {
        onProgress?.(index, files.length, file.name);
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
