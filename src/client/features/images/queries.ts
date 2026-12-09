import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { imageFileSchema } from "../../../shared/schemas/image.schema.ts";
import { api } from "../../lib/api.ts";

const listImages = api["sky-canvas"].api.canvases[":id"].images.$get;
export type CanvasImage = InferResponseType<typeof listImages, 200>["items"][number];
export function useImages(canvasId?: string) {
  return useQuery({
    queryKey: ["sky-canvas", "images", canvasId],
    enabled: !!canvasId,
    queryFn: async () => {
      if (!canvasId) throw new Error("请先选择画布");
      const response = await listImages({ param: { id: canvasId } });
      if (!response.ok) throw new Error("无法读取画布图片");
      return response.json();
    },
  });
}
async function dimensions(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const ratio = Math.min(1, 360 / image.naturalWidth, 300 / image.naturalHeight);
    return {
      width: Math.max(1, Math.round(image.naturalWidth * ratio)),
      height: Math.max(1, Math.round(image.naturalHeight * ratio)),
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
export function useImportImages(canvasId?: string) {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async (files: File[]) => {
      if (!canvasId) throw new Error("请先新建画布");
      const failed: string[] = [];
      for (const file of files) {
        try {
          if (!imageFileSchema.safeParse(file).success)
            throw new Error("仅支持 20MiB 以内 PNG、JPEG、WebP、GIF");
          const size = await dimensions(file);
          const form = new FormData();
          form.set("file", file);
          form.set("width", String(size.width));
          form.set("height", String(size.height));
          const response = await fetch(
            `/sky-canvas/api/canvases/${encodeURIComponent(canvasId)}/images`,
            { method: "POST", body: form },
          );
          if (!response.ok) throw new Error(`导入失败（${response.status}）`);
        } catch (cause) {
          failed.push(`${file.name}：${String(cause)}`);
        }
      }
      if (failed.length) throw new Error(failed.join("；"));
    },
    onSettled: () => queries.invalidateQueries({ queryKey: ["sky-canvas", "images", canvasId] }),
  });
}
