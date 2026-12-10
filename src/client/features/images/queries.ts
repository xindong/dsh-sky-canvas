import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { imageFileSchema } from "../../../shared/schemas/image.schema.ts";
import { translate } from "../../i18n/index.ts";
import { api } from "../../lib/api.ts";

const listImages = api["sky-canvas"].api.canvases[":id"].images.$get;
export type CanvasImage = InferResponseType<typeof listImages, 200>["items"][number];
export function useImages(canvasId?: string) {
  return useQuery({
    queryKey: ["sky-canvas", "images", canvasId],
    enabled: !!canvasId,
    queryFn: async () => {
      if (!canvasId) throw new Error(translate("image.pickCanvas"));
      const response = await listImages({ param: { id: canvasId } });
      if (!response.ok) throw new Error(translate("image.loadFailed"));
      return response.json();
    },
  });
}
async function dimensions(file: File) {
  const image = await createImageBitmap(file);
  try {
    const ratio = Math.min(1, 360 / image.width, 300 / image.height);
    return {
      width: Math.max(1, Math.round(image.width * ratio)),
      height: Math.max(1, Math.round(image.height * ratio)),
    };
  } finally {
    image.close();
  }
}
export function useImportImages(canvasId?: string) {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async (files: File[]) => {
      if (!canvasId) throw new Error(translate("assets.pickCanvas"));
      const failed: string[] = [];
      for (const file of files) {
        try {
          if (!imageFileSchema.safeParse(file).success)
            throw new Error(translate("image.unsupported"));
          const size = await dimensions(file);
          const form = new FormData();
          form.set("file", file);
          form.set("width", String(size.width));
          form.set("height", String(size.height));
          const response = await fetch(
            `/sky-canvas/api/canvases/${encodeURIComponent(canvasId)}/images`,
            { method: "POST", body: form },
          );
          if (!response.ok)
            throw new Error(translate("assets.importFailed", { status: response.status }));
        } catch (cause) {
          failed.push(`${file.name}：${String(cause)}`);
        }
      }
      if (failed.length) throw new Error(failed.join("；"));
    },
    onSettled: () => queries.invalidateQueries({ queryKey: ["sky-canvas", "images", canvasId] }),
  });
}
