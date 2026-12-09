const pdfUrl = "/sky-canvas/static/pdf.mjs";
const workerUrl = "/sky-canvas/static/pdf.worker.min.mjs";

import { checkSignal, withTimeout } from "./canvas.ts";

type PdfJs = typeof import("pdfjs-dist");
export type PdfWorkerMode = "worker" | "main-thread";

let ready:
  | Promise<{ pdfjs: PdfJs; worker?: import("pdfjs-dist").PDFWorker; mode: PdfWorkerMode }>
  | undefined;

/** 加载 pdf.js 并准备好解析线程（只做一次）；mode 说明实际用的是 Worker 还是主线程 */
export function loadPdfJs() {
  ready ??= (async () => {
    const pdfjs: PdfJs = await import(/* @vite-ignore */ pdfUrl);
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    let port: Worker | undefined;
    let worker: import("pdfjs-dist").PDFWorker | undefined;
    try {
      port = new Worker(workerUrl, { type: "module" });
      const activePort = port;
      const failed = new Promise<never>((_, reject) =>
        activePort.addEventListener("error", () => reject(new Error("worker 加载失败")), {
          once: true,
        }),
      );
      worker = new pdfjs.PDFWorker({ port: port as never });
      // 用一份最小的空文档试一下往返，确认 Worker 真的在工作
      await withTimeout(
        Promise.race([
          pdfjs
            .getDocument({ data: EMPTY_PDF.slice(), worker, useWasm: false })
            .promise.then((d) => d.destroy()),
          failed,
        ]),
        8000,
        "worker 无响应",
      );
      return { pdfjs, worker, mode: "worker" as const };
    } catch {
      worker?.destroy();
      port?.terminate();
      // 主线程模式：先导入 worker 模块，pdf.js 发现主线程已有处理器就不再尝试 Worker
      await import(/* @vite-ignore */ workerUrl);
      return { pdfjs, mode: "main-thread" as const };
    }
  })();
  return ready;
}

const assetBase = () => new URL("/sky-canvas/pdfjs/", location.origin).href;

export async function openPdf(source: { url?: string; data?: Uint8Array }, signal?: AbortSignal) {
  checkSignal(signal);
  const { pdfjs, worker } = await loadPdfJs();
  checkSignal(signal);
  const task = pdfjs.getDocument({
    ...source,
    ...(worker ? { worker } : {}),
    cMapUrl: `${assetBase()}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${assetBase()}standard_fonts/`,
    useWasm: false,
  });
  const abort = () => {
    void task.destroy();
  };
  signal?.addEventListener("abort", abort, { once: true });
  try {
    return await withTimeout(task.promise, 30000, "读取 PDF 超时", signal);
  } catch (error) {
    await task.destroy().catch(() => undefined);
    throw error;
  } finally {
    signal?.removeEventListener("abort", abort);
  }
}

/** 最小的合法空白 PDF（一页），用来确认 Worker 可用 */
const EMPTY_PDF = new TextEncoder().encode(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 10 10]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
);

export async function disposePdfRuntime() {
  const current = ready;
  ready = undefined;
  if (current) await current.then(({ worker }) => worker?.destroy()).catch(() => undefined);
}
