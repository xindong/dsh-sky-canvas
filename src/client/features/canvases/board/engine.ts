import type { PixiBoard } from "pixiboardjs";
import {
  attachConnections,
  attachDomTransformer,
  attachGrid,
  attachSelectionOverlay,
  attachSnapGuides,
  attachTextEditor,
  createPixiApplicationFactory,
  createPixiBoard,
  loadPixiRuntime,
  PixiBoardRenderer,
} from "pixiboardjs/browser";
import type { AssetRef } from "pixiboardjs/core";
import { createBoardIdFactory } from "../../../../shared/board/id.ts";
import { createNodeTypeRegistry } from "../../../../shared/board/node-types.ts";
import { createCommands } from "./commands.ts";
import { wirePointer } from "./pointer.ts";
import { textTheme } from "./theme.ts";

export async function createEngine(host: HTMLElement, overlay: HTMLElement, text: HTMLElement) {
  host.tabIndex = 0;
  const factory = createPixiApplicationFactory({
    resizeTo: host,
    antialias: true,
    backgroundAlpha: 0,
    resolution: Math.min(devicePixelRatio || 1, 2),
    autoDensity: true,
  });
  let app: Awaited<ReturnType<typeof factory>> | undefined;
  const pixi = await loadPixiRuntime();
  const acquireTexture = async (ref: AssetRef, { signal }: { signal: AbortSignal }) => {
    const response = await fetch(
      `/sky-canvas/api/assets/${encodeURIComponent(ref.assetId)}/content`,
      { signal },
    );
    if (!response.ok) throw new Error("无法读取图片");
    const image = await createImageBitmap(await response.blob());
    try {
      signal.throwIfAborted();
      const texture = pixi.Texture?.from(image);
      return {
        texture,
        width: image.width,
        height: image.height,
        release: () => {
          (texture as { destroy?: (source: boolean) => void })?.destroy?.(true);
          image.close();
        },
      };
    } catch (cause) {
      image.close();
      throw cause;
    }
  };
  let activeBoard: PixiBoard | undefined;
  const board = await createPixiBoard({
    container: host,
    core: {
      nodeTypes: createNodeTypeRegistry(),
      idFactory: createBoardIdFactory(
        () => new Set(activeBoard?.nodes.list().map((node) => node.id)),
      ),
    },
    interactions: { pointer: true, keyboard: true },
    snapping: { mode: "bounds" },
    motion: "system",
    ports: { events: window, createResizeObserver: (callback) => new ResizeObserver(callback) },
    rendererFactory: (options) =>
      new PixiBoardRenderer({
        ...options,
        acquireTexture,
        applicationFactory: async () => {
          app = await factory();
          return app;
        },
      }),
  });
  activeBoard = board;
  await board.ready;
  if (app?.canvas instanceof HTMLCanvasElement) host.append(app.canvas);
  const applyViewport = () => {
    const viewport = board.viewport.get();
    (app?.stage.scale as { set(x: number, y: number): void } | undefined)?.set(
      viewport.scale,
      viewport.scale,
    );
    (app?.stage.position as { set(x: number, y: number): void } | undefined)?.set(
      viewport.offset.x,
      viewport.offset.y,
    );
    app?.render?.();
  };
  const offViewport = board.on("viewport:change", applyViewport);
  applyViewport();
  const selection = attachSelectionOverlay(board, {
    container: overlay,
    groupBoxPadding: 0,
    nodeOutlines: "single",
    exitDuration: 200,
  });
  const transformer = attachDomTransformer(board, {
    overlay,
    surface: host,
    handles: ["nw", "ne", "se", "sw"],
    size: 9,
    exitDuration: 160,
  });
  const grid = attachGrid(board, { container: host, mode: "dots" });
  const guides = attachSnapGuides(board, { container: overlay });
  const editor = attachTextEditor(board, { container: text, ariaLabel: "编辑文字" });
  const connections = await attachConnections(board, {
    surface: host,
    overlay,
    enabled: true,
    persistSettings: false,
    exitDuration: 160,
    animation: { reveal: 0, retract: 0 },
  });
  board.text.setTheme(textTheme(host));
  const themeObserver = new MutationObserver(() => board.text.setTheme(textTheme(host)));
  themeObserver.observe(document.body, { attributes: true });
  themeObserver.observe(document.documentElement, { attributes: true });
  const commands = createCommands(board, editor, host);
  const offPointer = wirePointer(board, host, (at) => void commands.addNote(at), editor);
  let destroyed = false;
  return {
    board,
    commands,
    editor,
    destroy: async () => {
      if (destroyed) return;
      destroyed = true;
      themeObserver.disconnect();
      offPointer();
      commands.destroy();
      editor.destroy();
      connections.destroy();
      grid.destroy();
      guides.destroy();
      transformer.destroy();
      selection.destroy();
      offViewport();
      await board.destroy();
    },
  };
}
export type BoardEngine = Awaited<ReturnType<typeof createEngine>>;
export function focusBoard(board: PixiBoard) {
  board.focus();
}
