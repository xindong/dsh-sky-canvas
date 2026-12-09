// Adapted from Cindy sky-canvas/packages/preview (MIT).
import pica from "pica";

/**
 * 图片高清预览 Worker（纯 JS Lanczos3 轻锐化缩图 + 异步 WebP 编码）：
 * 1. Cindy 插件页 CSP 为 default-src 'self'（不允许 WASM / blob: Worker），
 *    因此 pica 显式使用 features: ["js"] 跑在同源模块 Worker 中，零 CSP 告警、不阻塞主线程；
 * 2. 缩图完成后立刻通过 createImageBitmap 零拷贝传回主线程上屏；
 * 3. 随后在后台异步队列中用 OffscreenCanvas.convertToBlob({ type: "image/webp", quality: 0.9 }) 编码落盘。
 */

type WorkerRequest = {
  id: number;
  bitmap: ImageBitmap;
  targetWidth: number;
  targetHeight: number;
  resize: boolean;
};

type WorkerScope = {
  onmessage: ((ev: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
};

const scope = self as unknown as WorkerScope;

let picaInstance: ReturnType<typeof pica> | undefined;
function getPica() {
  if (!picaInstance) picaInstance = pica({ features: ["js"], tile: 1024 });
  return picaInstance;
}

type EncodeJob = { id: number; canvas: OffscreenCanvas };
const encodeQueue: EncodeJob[] = [];
let draining = false;

function scheduleDrain() {
  if (draining) return;
  draining = true;
  setTimeout(async () => {
    try {
      while (encodeQueue.length > 0) {
        const job = encodeQueue.shift()!;
        try {
          const blob = await job.canvas.convertToBlob({ type: "image/webp", quality: 0.9 });
          const buffer = await blob.arrayBuffer();
          scope.postMessage(
            { id: job.id, phase: "encoded", buffer, mime: blob.type || "image/webp" },
            [buffer],
          );
        } catch (error) {
          scope.postMessage({
            id: job.id,
            phase: "encode-error",
            message: (error as Error)?.message ?? String(error),
          });
        }
        // 每编完一张让出事件循环，保证新来的 resize 任务优先响应上屏
        await new Promise<void>((r) => setTimeout(r, 0));
      }
    } finally {
      draining = false;
      if (encodeQueue.length > 0) scheduleDrain();
    }
  }, 0);
}

async function resizeToCanvas(
  bitmap: ImageBitmap,
  width: number,
  height: number,
  resize: boolean,
): Promise<OffscreenCanvas> {
  const dst = new OffscreenCanvas(width, height);
  if (!resize) {
    const ctx = dst.getContext("2d");
    if (!ctx) throw new Error("无法创建 2D 画布");
    ctx.drawImage(bitmap, 0, 0, width, height);
    return dst;
  }
  try {
    await getPica().resize(bitmap, dst, {
      filter: "lanczos3",
      unsharpAmount: 15,
      unsharpRadius: 0.5,
      unsharpThreshold: 3,
    });
    return dst;
  } catch {
    const ctx = dst.getContext("2d");
    if (!ctx) throw new Error("无法创建 2D 画布");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, width, height);
    return dst;
  }
}

scope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, bitmap, targetWidth, targetHeight, resize } = event.data;
  try {
    const dst = await resizeToCanvas(bitmap, targetWidth, targetHeight, resize);
    bitmap.close();
    const outBitmap = await createImageBitmap(dst);
    scope.postMessage(
      { id, phase: "bitmap", bitmap: outBitmap, width: targetWidth, height: targetHeight },
      [outBitmap],
    );
    encodeQueue.push({ id, canvas: dst });
    scheduleDrain();
  } catch (error) {
    try {
      bitmap.close();
    } catch {
      /* ignore */
    }
    scope.postMessage({ id, phase: "error", message: (error as Error)?.message ?? String(error) });
  }
};
