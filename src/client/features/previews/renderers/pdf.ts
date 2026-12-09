// Adapted from Cindy sky-canvas/packages/preview (MIT).
/// <reference types="vite/client" />
import type { PreviewRenderer } from "../index.ts";
import { checkSignal, encode, withTimeout } from "./canvas.ts";
import { disposePdfRuntime, openPdf } from "./pdf-runtime.ts";

export { loadPdfJs, openPdf } from "./pdf-runtime.ts";

/**
 * PDF 预览（pdf.js，画布页内渲染）：按页出图，返回总页数。
 *
 * Cindy 插件页的 CSP 是 default-src 'self'：不允许 WASM、eval、blob: 脚本，同源 Worker 可以。所以
 * - 解析放在同源的模块 Worker 里；Worker 起不来时退回页面主线程（导入同一个 worker 模块，pdf.js 自动改用主线程处理）；
 * - 关掉 WASM（JPEG2000 等少数图片格式会画不出来，文字与矢量不受影响）；pdf.js 5 自己检测 eval 是否可用；
 * - 字符映射（cMap，中日韩字体不内嵌时需要）和 14 种标准字体随插件打包在 pdfjs/ 目录，按需读取。
 */
/** 把第 page 页按长边 maxEdge 画到画布上（白底） */
export async function renderPdfPage(
  doc: import("pdfjs-dist").PDFDocumentProxy,
  pageNumber: number,
  maxEdge: number,
  signal?: AbortSignal,
) {
  checkSignal(signal);
  const page = await doc.getPage(Math.min(Math.max(1, pageNumber), doc.numPages));
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: maxEdge / Math.max(base.width, base.height) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  // 按打印方式渲染：屏幕显示方式在分段之间等 requestAnimationFrame，页面在后台（Cindy 里画布没在前台）时帧回调暂停，渲染会卡住
  const task = page.render({ canvas, viewport, intent: "print" } as never);
  const abort = () => task.cancel();
  signal?.addEventListener("abort", abort, { once: true });
  try {
    await withTimeout(task.promise, 30000, "渲染 PDF 页面超时", signal);
  } catch (error) {
    task.cancel();
    throw error;
  } finally {
    signal?.removeEventListener("abort", abort);
    page.cleanup();
  }
  return {
    canvas,
    width: canvas.width,
    height: canvas.height,
    pageWidth: base.width,
    pageHeight: base.height,
  };
}

/**
 * 翻页时同一份 PDF 会连续出好几页：打开的文档按地址留 KEEP 毫秒，期间复用，不重复下载和解析。
 */
const KEEP = 30_000;
type PdfEntry = {
  doc: Promise<import("pdfjs-dist").PDFDocumentProxy>;
  users: number;
  timer?: ReturnType<typeof setTimeout>;
};
const opened = new Map<string, PdfEntry>();
function borrowPdf(url: string) {
  let entry = opened.get(url);
  if (!entry) {
    entry = { doc: openPdf({ url }), users: 0 };
    opened.set(url, entry);
    entry.doc.catch(() => {
      if (opened.get(url) === entry) opened.delete(url);
    });
  }
  clearTimeout(entry.timer);
  entry.users++;
  const current = entry;
  return {
    doc: current.doc,
    release() {
      current.users--;
      if (current.users > 0 || opened.get(url) !== current) return;
      current.timer = setTimeout(() => {
        opened.delete(url);
        void current.doc.then((doc) => doc.destroy()).catch(() => undefined);
      }, KEEP);
    },
  };
}

export async function disposePdfDocuments() {
  const documents = [...opened.values()];
  opened.clear();
  await Promise.all(
    documents.map(async (entry) => {
      clearTimeout(entry.timer);
      await entry.doc.then((doc) => doc.destroy()).catch(() => undefined);
    }),
  );
  await disposePdfRuntime();
}

export const pdfPages: PreviewRenderer<ImageBitmap> = {
  id: "pdf-pages",
  revision: 2,
  runtime: "page",
  kinds: ["file"],
  supports: ({ mime, name }) => mime === "application/pdf" || /\.pdf$/i.test(name ?? ""),
  async render({ url, maxEdge, page = 1, signal }) {
    checkSignal(signal);
    const borrowed = borrowPdf(url);
    try {
      const doc = await borrowed.doc;
      checkSignal(signal);
      const out = await renderPdfPage(doc, page, maxEdge, signal);
      const encoded = await encode(out.canvas, out.width, out.height, 0.9);
      if (signal?.aborted) {
        encoded.image.close();
        checkSignal(signal);
      }
      // 节点比例按第 1 页（后面的页尺寸不同时按比例放进节点）
      const first =
        page === 1
          ? out
          : await doc.getPage(1).then((p) => {
              const v = p.getViewport({ scale: 1 });
              return { pageWidth: v.width, pageHeight: v.height };
            });
      return {
        ...encoded,
        width: out.width,
        height: out.height,
        intrinsicWidth: Math.round(first.pageWidth),
        intrinsicHeight: Math.round(first.pageHeight),
        pageCount: doc.numPages,
      };
    } finally {
      borrowed.release();
    }
  },
};
