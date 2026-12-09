import { checkSignal, encode } from "./canvas.ts";
export const PAGE_WIDTH = 640,
  PAGE_HEIGHT = 905;
export const PAD = 36,
  MAX_PAGES = 60,
  MAX_TEXT = 400_000;
export const SANS =
  'Inter, system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif';
export const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

export async function readText(url: string, signal?: AbortSignal): Promise<string> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`读取文档失败（HTTP ${response.status}）`);
  return (await response.blob()).slice(0, MAX_TEXT).text();
}

/** 输出一页：按长边 maxEdge 放大或缩小，保持页面比例 */
export async function output(
  canvas: CanvasImageSource,
  maxEdge: number,
  pageCount: number,
  signal?: AbortSignal,
) {
  const scale = maxEdge / PAGE_HEIGHT;
  const width = Math.round(PAGE_WIDTH * scale),
    height = Math.round(PAGE_HEIGHT * scale);
  checkSignal(signal);
  const encoded = await encode(canvas, width, height, 0.9);
  if (signal?.aborted) {
    encoded.image.close();
    checkSignal(signal);
  }
  return {
    ...encoded,
    width,
    height,
    intrinsicWidth: PAGE_WIDTH,
    intrinsicHeight: PAGE_HEIGHT,
    pageCount,
  };
}
