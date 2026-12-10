// Source: Cindy sky-canvas board/canvasArchive.ts exportCanvasPng (MIT).
import type { PixiBoard } from "pixiboardjs";
import { loadPixiRuntime } from "pixiboardjs/browser";
import { translate } from "../../../i18n/index.ts";

const MAX_EDGE = 4096;
const PADDING = 48;
type Stage = {
  scale: { x: number; y: number; set(x: number, y: number): void };
  position: { x: number; y: number; set(x: number, y: number): void };
};
export type ExportApp = {
  stage: Stage;
  render?: () => void;
  renderer?: { extract?: { canvas(options: unknown): HTMLCanvasElement } };
};
const safeName = (name: string) =>
  name
    .trim()
    // biome-ignore lint/suspicious/noControlCharactersInRegex: strip control characters from file names
    .replace(/[\\/:*?"<>|\x00-\x1f]+/g, "_")
    .slice(0, 64)
    .trim() || "sky-canvas";
const paint = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

/** 导出为 PNG：有选中节点时只导选区，否则导全部内容；最高 2x、长边 ≤ 4096。 */
export async function exportCanvasPng(
  app: ExportApp | undefined,
  board: PixiBoard,
  host: HTMLElement,
  canvasName: string,
): Promise<{ filename: string; selectedOnly: boolean }> {
  if (!app?.renderer?.extract?.canvas) throw new Error(translate("export.notReady"));
  const all = board.nodes.list().filter((node) => node.visible !== false);
  const picked = all.filter((node) => board.selection.get().includes(node.id));
  const targets = picked.length ? picked : all;
  if (!targets.length) throw new Error(translate("export.empty"));
  const minX = Math.min(...targets.map((n) => n.x)),
    minY = Math.min(...targets.map((n) => n.y));
  const maxX = Math.max(...targets.map((n) => n.x + n.width)),
    maxY = Math.max(...targets.map((n) => n.y + n.height));
  const width = maxX - minX + PADDING * 2,
    height = maxY - minY + PADDING * 2;
  const resolution = Math.min(2, Math.max(0.25, MAX_EDGE / Math.max(width, height)));
  const pixi = (await loadPixiRuntime()) as unknown as {
    Rectangle: new (x: number, y: number, w: number, h: number) => unknown;
  };
  await paint();
  const { stage } = app;
  const saved = [stage.scale.x, stage.scale.y, stage.position.x, stage.position.y] as const;
  let canvas: HTMLCanvasElement;
  try {
    stage.scale.set(1, 1);
    stage.position.set(0, 0);
    canvas = app.renderer.extract.canvas({
      target: stage,
      frame: new pixi.Rectangle(minX - PADDING, minY - PADDING, width, height),
      resolution,
      clearColor:
        getComputedStyle(host).getPropertyValue("--dsw-alias-bg-layer-1").trim() || "#fff",
      antialias: true,
    });
  } finally {
    stage.scale.set(saved[0], saved[1]);
    stage.position.set(saved[2], saved[3]);
    app.render?.();
  }
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error(translate("export.pngFailed")))),
      "image/png",
    ),
  );
  const filename = `${safeName(canvasName)}${picked.length ? "-selection" : ""}.png`;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  return { filename, selectedOnly: picked.length > 0 };
}
