import { withTimeout } from "./canvas.ts";
import { MAX_PAGES, MONO, PAD, PAGE_HEIGHT, PAGE_WIDTH, SANS } from "./document-shared.ts";

// ---- Markdown / HTML：排成网页再截图 ----
const RICH_CSS = `h1{font-size:24px;font-weight:700;margin:0 0 12px;color:#0f172a;border-bottom:2px solid #e2e8f0;padding-bottom:8px}h2{font-size:20px;font-weight:700;margin:16px 0 10px;color:#0f172a}h3{font-size:17px;font-weight:600;margin:14px 0 8px;color:#1e293b}p{margin:0 0 10px}ul,ol{margin:0 0 10px;padding-left:24px}li{margin:3px 0}code{font:13px ${MONO};background:#f1f5f9;padding:2px 5px;border-radius:4px;color:#be185d}pre{background:#0f172a;color:#e2e8f0;padding:12px 14px;border-radius:8px;overflow:hidden;margin:0 0 12px;white-space:pre-wrap}pre code{background:transparent;color:inherit;padding:0}blockquote{border-left:4px solid #cbd5e1;margin:0 0 12px;padding:4px 14px;color:#475569;background:#f8fafc}a{color:#2563eb;text-decoration:none}table{border-collapse:collapse;margin:0 0 12px}th,td{border:1px solid #e2e8f0;padding:5px 9px}th{background:#f1f5f9}hr{border:0;border-top:1px solid #e2e8f0;margin:14px 0}strong{font-weight:700;color:#0f172a}img{max-width:100%}`;
const SCOPED_CSS = RICH_CSS.replace(
  /(^|})\s*([^{}]+)\{/g,
  (_m, brace: string, sel: string) =>
    brace +
    sel
      .split(",")
      .map((s) => `.sky-doc ${s.trim()}`)
      .join(", ") +
    "{",
);
const FORBID_TAGS = [
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "link",
  "meta",
  "base",
  "form",
  "input",
  "button",
  "textarea",
  "select",
  "frame",
  "frameset",
  "applet",
  "noscript",
  "template",
];

async function sanitized(html: string): Promise<DocumentFragment> {
  const { default: DOMPurify } = await import("dompurify");
  const fragment = DOMPurify.sanitize(html, {
    RETURN_DOM_FRAGMENT: true,
    FORBID_TAGS,
    FORBID_ATTR: ["srcdoc"],
  });
  if (!fragment) throw new Error("无法清洗文档");
  // 外链与相对路径图片读不到，也可能让截图失败：换成文字占位
  for (const img of Array.from(fragment.querySelectorAll("img"))) {
    if ((img.getAttribute("src") || "").startsWith("data:")) continue;
    const span = document.createElement("span");
    span.setAttribute("style", "color:#94a3b8");
    span.textContent = `[图：${img.getAttribute("alt") || "图片"}]`;
    img.replaceWith(span);
  }
  return fragment;
}

export async function domPage(
  html: string,
  page: number,
  scale = 2,
  signal?: AbortSignal,
): Promise<{ canvas: HTMLCanvasElement; pageCount: number }> {
  const { domToCanvas } = await import("modern-screenshot");
  const viewport = PAGE_HEIGHT - PAD * 2;
  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${PAGE_WIDTH}px;pointer-events:none;z-index:-1;`;
  // 一页 = 固定高的纸张，内容区上下留白，按页把正文向上平移
  const sheet = document.createElement("div");
  sheet.className = "sky-doc";
  sheet.style.cssText = `box-sizing:border-box;width:${PAGE_WIDTH}px;height:${PAGE_HEIGHT}px;padding:${PAD}px;background:#fff;overflow:hidden;font:15px/1.65 ${SANS};color:#1f2937;`;
  const window_ = document.createElement("div");
  window_.style.cssText = `height:${viewport}px;overflow:hidden;`;
  const body = document.createElement("div");
  const style = document.createElement("style");
  style.textContent = SCOPED_CSS;
  body.append(await sanitized(html));
  window_.append(body);
  sheet.append(style, window_);
  host.append(sheet);
  document.body.append(host);
  try {
    await new Promise((resolve) => setTimeout(resolve, 0));
    const pageCount = Math.max(1, Math.min(MAX_PAGES, Math.ceil(body.scrollHeight / viewport)));
    const index = Math.min(Math.max(1, page), pageCount) - 1;
    body.style.transform = `translateY(${-index * viewport}px)`;
    const canvas = await withTimeout(
      domToCanvas(sheet, {
        width: PAGE_WIDTH,
        height: PAGE_HEIGHT,
        scale,
        backgroundColor: "#ffffff",
        timeout: 12_000,
      }),
      12_000,
      "文档预览超时",
      signal,
    );
    return { canvas, pageCount };
  } finally {
    host.remove();
  }
}
