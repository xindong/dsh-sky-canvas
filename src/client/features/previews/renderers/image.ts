// Adapted from Cindy sky-canvas/packages/preview (MIT).

import type { PreviewRenderer } from "../index.ts";
import { checkSignal, encode } from "./canvas.ts";
import { fitImagePreviewSize } from "./image-size.ts";

import { getImageWorker, processInWorker } from "./image-worker.ts";

/**
 * 高清图片预览（r2）：
 * - 按像素面积上限（2048×1536）与单边上限（4096）计算目标尺寸，兼顾 2x 屏清晰度与竖版长图可读性；
 * - 尺寸与体积（≤ 4 MB）均在预算内直接复用原件，零重压缩损失；
 * - 需缩放或压缩的大图送入独立同源 Worker：pica 纯 JS Lanczos3 + 轻锐化完成后立刻返回 ImageBitmap 上屏，
 *   后台异步编码 WebP（quality: 0.9）落盘，全程遵守插件页 CSP（无 WASM / 无 blob: Worker）。
 */
export const imageThumbnail: PreviewRenderer<ImageBitmap> = {
  id: "image-thumb",
  revision: 2,
  runtime: "page",
  kinds: ["image"],
  supports: ({ mime }) => mime !== "image/svg+xml",
  async render({ url, bytes, signal }) {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`读取原图失败（HTTP ${response.status}）`);
    const blob = await response.blob();
    const original = await createImageBitmap(blob);
    if (signal?.aborted) {
      original.close();
      checkSignal(signal);
    }
    const intrinsic = { intrinsicWidth: original.width, intrinsicHeight: original.height };
    const plan = fitImagePreviewSize(original.width, original.height, bytes ?? blob.size);
    if (plan.useOriginal) {
      return {
        blob,
        image: original,
        width: original.width,
        height: original.height,
        useOriginal: true,
        ...intrinsic,
      };
    }
    const w = getImageWorker();
    if (w) {
      try {
        const result = await processInWorker(
          w,
          original,
          plan.width,
          plan.height,
          plan.resize,
          signal,
        );
        return { ...result, ...intrinsic };
      } catch {
        checkSignal(signal);
        // Worker 不可用时退回主线程编码（需重新解码原图，因为原 ImageBitmap 可能已被 transfer）
        const retryBitmap = await createImageBitmap(blob);
        const encoded = await encode(retryBitmap, plan.width, plan.height, 0.9);
        retryBitmap.close();
        if (signal?.aborted) {
          encoded.image.close();
          checkSignal(signal);
        }
        return { ...encoded, width: plan.width, height: plan.height, ...intrinsic };
      }
    }
    const encoded = await encode(original, plan.width, plan.height, 0.9);
    original.close();
    if (signal?.aborted) {
      encoded.image.close();
      checkSignal(signal);
    }
    return { ...encoded, width: plan.width, height: plan.height, ...intrinsic };
  },
};
