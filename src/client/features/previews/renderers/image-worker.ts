// Adapted from Cindy sky-canvas image preview dispatcher (MIT).
type WorkerBitmapMessage = {
  id: number;
  phase: "bitmap";
  bitmap: ImageBitmap;
  width: number;
  height: number;
};
type WorkerEncodedMessage = { id: number; phase: "encoded"; buffer: ArrayBuffer; mime: string };
type WorkerErrorMessage = { id: number; phase: "error" | "encode-error"; message: string };
type WorkerMessage = WorkerBitmapMessage | WorkerEncodedMessage | WorkerErrorMessage;

type PendingJob = {
  resolveBitmap: (value: { bitmap: ImageBitmap; width: number; height: number }) => void;
  rejectBitmap: (error: Error) => void;
  resolveBlob: (blob: Blob) => void;
  rejectBlob: (error: Error) => void;
  bitmapSettled: boolean;
  cleanup(): void;
};

const MAX_PENDING_ENCODES = 6;
let worker: Worker | null | undefined;
let nextJobId = 1;
const pendingJobs = new Map<number, PendingJob>();
let inflightEncodes = 0;
const encodeWaiters: Array<() => void> = [];

function releaseEncodeSlot() {
  inflightEncodes = Math.max(0, inflightEncodes - 1);
  encodeWaiters.shift()?.();
}

async function waitForEncodeSlot() {
  if (inflightEncodes >= MAX_PENDING_ENCODES) {
    await new Promise<void>((resolve) => encodeWaiters.push(resolve));
  }
  inflightEncodes++;
}

export function getImageWorker(): Worker | null {
  if (worker !== undefined) return worker;
  if (typeof Worker === "undefined") {
    worker = null;
    return null;
  }
  try {
    const w = new Worker("/sky-canvas/static/image.worker.js", { type: "module" });
    w.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const msg = event.data;
      const job = pendingJobs.get(msg.id);
      if (!job) {
        if (msg.phase === "bitmap") msg.bitmap.close();
        return;
      }
      if (msg.phase === "bitmap") {
        job.bitmapSettled = true;
        job.resolveBitmap({ bitmap: msg.bitmap, width: msg.width, height: msg.height });
      } else if (msg.phase === "encoded") {
        job.cleanup();
        pendingJobs.delete(msg.id);
        releaseEncodeSlot();
        job.resolveBlob(new Blob([msg.buffer], { type: msg.mime || "image/webp" }));
      } else if (msg.phase === "encode-error") {
        job.cleanup();
        pendingJobs.delete(msg.id);
        releaseEncodeSlot();
        job.rejectBlob(new Error(msg.message || "图片预览编码失败"));
      } else {
        job.cleanup();
        pendingJobs.delete(msg.id);
        releaseEncodeSlot();
        const err = new Error(msg.message || "图片预览生成失败");
        if (!job.bitmapSettled) job.rejectBitmap(err);
        job.rejectBlob(err);
      }
    };
    w.onerror = () => {
      for (const job of pendingJobs.values()) {
        job.cleanup();
        const err = new Error("图片预览 Worker 异常");
        if (!job.bitmapSettled) job.rejectBitmap(err);
        job.rejectBlob(err);
      }
      pendingJobs.clear();
      inflightEncodes = 0;
      while (encodeWaiters.length) encodeWaiters.shift()?.();
      w.terminate();
      worker = null;
    };
    worker = w;
    return w;
  } catch {
    worker = null;
    return null;
  }
}

export async function processInWorker(
  w: Worker,
  original: ImageBitmap,
  targetWidth: number,
  targetHeight: number,
  resize: boolean,
  signal?: AbortSignal,
): Promise<{ image: ImageBitmap; width: number; height: number; blobPromise: Promise<Blob> }> {
  await waitForEncodeSlot();
  if (signal?.aborted) {
    releaseEncodeSlot();
    signal.throwIfAborted();
  }
  const id = nextJobId++;
  let resolveBitmap!: (value: { bitmap: ImageBitmap; width: number; height: number }) => void;
  let rejectBitmap!: (error: Error) => void;
  let resolveBlob!: (blob: Blob) => void;
  let rejectBlob!: (error: Error) => void;
  const bitmapPromise = new Promise<{ bitmap: ImageBitmap; width: number; height: number }>(
    (res, rej) => {
      resolveBitmap = res;
      rejectBitmap = rej;
    },
  );
  const blobPromise = new Promise<Blob>((res, rej) => {
    resolveBlob = res;
    rejectBlob = rej;
  });
  // 避免调用方尚未挂载 catch 时出现未捕获 rejection 告警
  blobPromise.catch(() => undefined);

  const fail = (error: Error) => {
    const job = pendingJobs.get(id);
    if (!job) return;
    job.cleanup();
    pendingJobs.delete(id);
    releaseEncodeSlot();
    if (!job.bitmapSettled) job.rejectBitmap(error);
    job.rejectBlob(error);
  };
  const abort = () => fail(new DOMException("图片预览已取消", "AbortError"));
  const timer = setTimeout(() => fail(new Error("图片预览 Worker 超时")), 30_000);
  signal?.addEventListener("abort", abort, { once: true });
  pendingJobs.set(id, {
    resolveBitmap,
    rejectBitmap,
    resolveBlob,
    rejectBlob,
    bitmapSettled: false,
    cleanup: () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    },
  });
  try {
    w.postMessage({ id, bitmap: original, targetWidth, targetHeight, resize }, [original]);
  } catch (error) {
    fail(error instanceof Error ? error : new Error(String(error)));
  }
  const done = await bitmapPromise;
  return { image: done.bitmap, width: done.width, height: done.height, blobPromise };
}

export function disposeImageWorker() {
  worker?.terminate();
  worker = undefined;
  const error = new Error("图片预览服务已关闭");
  for (const job of pendingJobs.values()) {
    job.cleanup();
    if (!job.bitmapSettled) job.rejectBitmap(error);
    job.rejectBlob(error);
  }
  pendingJobs.clear();
  inflightEncodes = 0;
  while (encodeWaiters.length) encodeWaiters.shift()?.();
}
