import { MAX_PAGES, MONO, PAD, PAGE_HEIGHT, PAGE_WIDTH } from "./document-shared.ts";

// ---- 纯文本：逐行排版 ----
const TEXT_SIZE = 14,
  LINE = Math.round(TEXT_SIZE * 1.6);
function wrap(
  ctx: OffscreenCanvasRenderingContext2D,
  text: string,
  width: number,
  limit: number,
): string[] {
  const lines: string[] = [];
  for (const paragraph of text
    .replace(/\t/g, "    ")
    .replaceAll(String.fromCharCode(0), "")
    .split(/\r?\n/)) {
    if (lines.length >= limit) break;
    if (!paragraph) {
      lines.push("");
      continue;
    }
    let current = "";
    for (const char of paragraph) {
      if (ctx.measureText(current + char).width > width && current) {
        lines.push(current);
        current = char.trimStart();
        if (lines.length >= limit) break;
      } else current += char;
    }
    if (current && lines.length < limit) lines.push(current);
  }
  return lines;
}
export function textPage(
  text: string,
  page: number,
  scale = 2,
): { canvas: OffscreenCanvas; pageCount: number } {
  const perPage = Math.floor((PAGE_HEIGHT - PAD * 2) / LINE);
  const measure = new OffscreenCanvas(8, 8).getContext("2d");
  if (!measure) throw new Error("无法创建 2D 画布");
  measure.font = `400 ${TEXT_SIZE}px ${MONO}`;
  const lines = wrap(
    measure,
    text.trim() || "（空文件）",
    PAGE_WIDTH - PAD * 2,
    perPage * MAX_PAGES,
  );
  const pageCount = Math.max(1, Math.ceil(lines.length / perPage));
  const index = Math.min(Math.max(1, page), pageCount) - 1;
  const canvas = new OffscreenCanvas(PAGE_WIDTH * scale, PAGE_HEIGHT * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建 2D 画布");
  ctx.scale(scale, scale);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  ctx.fillStyle = "#1f2937";
  ctx.font = `400 ${TEXT_SIZE}px ${MONO}`;
  ctx.textBaseline = "top";
  lines.slice(index * perPage, (index + 1) * perPage).forEach((line, i) => {
    ctx.fillText(line, PAD, PAD + i * LINE);
  });
  return { canvas, pageCount };
}
