import type { PreviewRenderer } from "../index.ts";
import { checkSignal } from "./canvas.ts";
import { domPage } from "./document-dom.ts";
import { output, PAGE_HEIGHT, readText } from "./document-shared.ts";
import { textPage } from "./document-text.ts";

export { PAGE_HEIGHT, PAGE_WIDTH } from "./document-shared.ts";
export const documentPages: PreviewRenderer<ImageBitmap> = {
  id: "doc-page",
  revision: 2,
  runtime: "page",
  kinds: ["markdown", "text-file"],
  async render({ url, kind, maxEdge, page = 1, signal }) {
    const text = await readText(url, signal);
    // 直接按目标高清分辨率 1:1 渲染（2048px 时 scale≈2.26），比超采样再 drawImage 缩小文字更锐利且更省内存
    const scale = Math.max(1, maxEdge / PAGE_HEIGHT);
    if (kind === "text-file") {
      const r = textPage(text, page, scale);
      return output(r.canvas, maxEdge, r.pageCount, signal);
    }
    try {
      const html = (await import("markdown-it"))
        .default({ html: false, linkify: true, typographer: true })
        .render(text);
      const r = await domPage(html, page, scale, signal);
      return output(r.canvas, maxEdge, r.pageCount, signal);
    } catch {
      checkSignal(signal);
      // 截图失败时退回纯文本排版
      const r = textPage(text, page, scale);
      return output(r.canvas, maxEdge, r.pageCount, signal);
    }
  },
};
