// Adapted from Cindy sky-canvas/packages/preview (MIT).
/** 页面渲染器共用：按长边等比缩放到画布，编码 webp。 */
export function fitEdge(width: number, height: number, maxEdge: number) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export async function encode(
  source: CanvasImageSource,
  width: number,
  height: number,
  quality = 0.86,
): Promise<{ blob: Blob; image: ImageBitmap }> {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("无法创建 2D 画布");
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, width, height);
  const blob = await canvas.convertToBlob({ type: "image/webp", quality });
  return { blob, image: canvas.transferToImageBitmap() };
}

export function checkSignal(signal?: AbortSignal) {
  signal?.throwIfAborted();
}

export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  message: string,
  signal?: AbortSignal,
): Promise<T> {
  checkSignal(signal);
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    };
    const abort = () => {
      cleanup();
      reject(signal?.reason ?? new DOMException("预览已取消", "AbortError"));
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(message));
    }, ms);
    signal?.addEventListener("abort", abort, { once: true });
    promise.then(
      (value) => {
        cleanup();
        resolve(value);
      },
      (error) => {
        cleanup();
        reject(error);
      },
    );
  });
}
