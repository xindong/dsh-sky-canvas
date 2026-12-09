// Adapted from Cindy sky-canvas/packages/protocol/src/assets.ts (MIT).
/** 非图片预览（视频封面、3D、发给 AI 的附图）默认长边上限。 */
export const PREVIEW_EDGE = 1024;
/** 图片高清预览基准边长（2x Retina 屏铺到 1024 CSS px 依然 1:1 点对点锐利）。 */
export const IMAGE_PREVIEW_EDGE = 2048;
/** 图片高清预览总像素面积上限（2048 × 1536 ≈ 315 万像素），统一控住单张 GPU 显存。 */
export const IMAGE_PREVIEW_MAX_PIXELS = 2048 * 1536;
/** 超长拼接图单边上限（配合面积上限保住 1:4 详情长图的短边清晰度，同时低于 4096 WebGL 纹理安全线）。 */
export const IMAGE_PREVIEW_MAX_LONG_EDGE = 4096;
/** 像素已在高清预览范围内且体积不超过 4 MB 的图片直接复用原件；超大无损原件（如未压缩 PNG/BMP）仍走 WebP 预览压小体积。 */
export const IMAGE_PREVIEW_ORIGINAL_MAX_BYTES = 4 * 1024 * 1024;

/**
 * 计算图片高清预览目标尺寸：
 * - 普通横竖图按面积上限缩放（如 3840×2160 → 2365×1330，3000×4000 → 1536×2048）；
 * - 极长图额外受单边 4096 约束（如 1200×9600 → 512×4096），避免超长图短边被压糊或爆纹理尺寸；
 * - 尺寸与体积均在预算内时返回 useOriginal: true，避免无谓二次编码。
 */
export function fitImagePreviewSize(
  width: number,
  height: number,
  bytes?: number,
): { width: number; height: number; resize: boolean; useOriginal: boolean } {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const scaleByArea = Math.sqrt(IMAGE_PREVIEW_MAX_PIXELS / (w * h));
  const scaleByLong = IMAGE_PREVIEW_MAX_LONG_EDGE / Math.max(w, h);
  const scale = Math.min(1, scaleByArea, scaleByLong);
  const resize = scale < 0.9999;
  const outW = resize ? Math.max(1, Math.round(w * scale)) : w;
  const outH = resize ? Math.max(1, Math.round(h * scale)) : h;
  const useOriginal = !resize && (bytes === undefined || bytes <= IMAGE_PREVIEW_ORIGINAL_MAX_BYTES);
  return { width: outW, height: outH, resize, useOriginal };
}

export function extensionOf(name?: string): string {
  const match = /\.([a-z0-9]{1,8})(?:[?#].*)?$/i.exec(name ?? "");
  return match ? match[1].toLowerCase() : "";
}
