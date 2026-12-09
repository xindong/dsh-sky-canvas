// Adapted from Cindy sky-canvas/packages/preview (MIT).
import type { PreviewRenderer } from "../index.ts";
import { encode } from "./canvas.ts";

/** HTML 独立预览（ADR 0026）：完整文档 → sandbox iframe → 当前页截图。 */
export const HTML_WIDTH = 1024,
  HTML_PLACEHOLDER_HEIGHT = 768;
const MIN_HEIGHT = 360;
const MAX_BYTES = 400_000;

import { check, dimensions, htmlDocument, wait } from "./html-document.ts";

export const htmlPages: PreviewRenderer<ImageBitmap> = {
  id: "html-page",
  revision: 1,
  runtime: "page",
  kinds: ["html"],
  async render({ url, maxEdge, page = 1, signal }) {
    check(signal);
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error("读取 HTML 失败（HTTP " + response.status + "）");
    const source = await htmlDocument(await (await response.blob()).slice(0, MAX_BYTES).text());
    check(signal);
    const iframe = document.createElement("iframe");
    iframe.setAttribute("sandbox", "allow-same-origin");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.cssText =
      "position:fixed;left:-20000px;top:0;width:" +
      HTML_WIDTH +
      "px;height:" +
      MIN_HEIGHT +
      "px;border:0;pointer-events:none;";
    try {
      const loaded = new Promise<void>((resolve, reject) => {
        iframe.onload = () => resolve();
        iframe.onerror = () => reject(new Error("HTML iframe 无法加载"));
      });
      iframe.srcdoc = source;
      document.body.append(iframe);
      await wait(loaded, 3000, signal);
      const doc = iframe.contentDocument;
      if (!doc?.body || !doc.querySelector("meta[http-equiv]"))
        throw new Error("HTML iframe 文档不可用");
      await wait(
        Promise.all(
          Array.from(doc.images).map((img) =>
            img.complete
              ? Promise.resolve()
              : new Promise<void>((resolve) => {
                  img.onload = () => resolve();
                  img.onerror = () => resolve();
                }),
          ),
        ),
        1500,
        signal,
      ).catch(() => check(signal));
      const { height, pageHeight, pageCount } = dimensions(doc);
      // 先以最小视口测内容，截图时保持这个视口，避免 vh 高度随分页反复膨胀。
      const index = Math.min(pageCount, Math.max(1, Math.floor(page) || 1)) - 1;
      const scale = maxEdge / Math.max(HTML_WIDTH, pageHeight);
      const win = iframe.contentWindow!;
      const bodyBg = win.getComputedStyle(doc.body).backgroundColor;
      const rootBg = win.getComputedStyle(doc.documentElement).backgroundColor;
      const opaque = (color: string) => color !== "rgba(0, 0, 0, 0)" && color !== "transparent";
      const background = opaque(bodyBg) ? bodyBg : opaque(rootBg) ? rootBg : "#ffffff";
      const { domToCanvas } = await import("modern-screenshot");
      const canvas = await wait(
        domToCanvas(doc.documentElement, {
          width: HTML_WIDTH,
          height: pageHeight,
          scale,
          backgroundColor: background,
          timeout: 8000,
          // 避免截图器另行扫描字体样式表，外链字体不属于静态预览范围。
          font: false,
          // CSP 已阻止子页联网；截图器也不从父页替它下载 CSS 背景图。
          fetchFn: async (resource) =>
            resource.startsWith("data:")
              ? resource
              : "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1' height='1'/%3E",
          onCreateForeignObjectSvg(svg) {
            const foreign = svg.querySelector("foreignObject")!;
            const clone = foreign.firstElementChild as HTMLElement;
            const viewport = clone.ownerDocument.createElement("div");
            viewport.style.cssText =
              "width:" +
              HTML_WIDTH +
              "px;height:" +
              pageHeight +
              "px;overflow:hidden;position:relative;background:" +
              background;
            clone.style.setProperty("height", height + "px", "important");
            clone.style.setProperty("overflow", "visible", "important");
            clone.style.setProperty(
              "transform",
              "translateY(" + -index * pageHeight + "px)",
              "important",
            );
            foreign.replaceChildren(viewport);
            viewport.append(clone);
          },
        }),
        10_000,
        signal,
      );
      check(signal);
      const width = Math.max(1, Math.round(HTML_WIDTH * scale)),
        outputHeight = Math.max(1, Math.round(pageHeight * scale));
      const encoded = await encode(canvas, width, outputHeight, 0.9);
      if (signal?.aborted) {
        encoded.image.close();
        check(signal);
      }
      return {
        ...encoded,
        width,
        height: outputHeight,
        intrinsicWidth: HTML_WIDTH,
        intrinsicHeight: pageHeight,
        pageCount,
      };
    } finally {
      iframe.onload = null;
      iframe.onerror = null;
      iframe.remove();
    }
    // 失败由现有素材预览流程处理：显示占位，不增加另一套渲染路径。
  },
};
