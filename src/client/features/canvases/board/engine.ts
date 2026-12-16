import type { PixiBoard } from "pixiboardjs";
import {
  attachConnections,
  attachDomTransformer,
  attachGrid,
  attachSelectionOverlay,
  attachSnapGuides,
  attachTextEditor,
  type ConnectionDropInfo,
  createPixiApplicationFactory,
  createPixiBoard,
  PixiBoardRenderer,
} from "pixiboardjs/browser";
import { createBoardIdFactory } from "../../../../shared/board/id.ts";
import { createNodeTypeRegistry } from "../../../../shared/board/node-types.ts";
import { translate } from "../../../i18n/index.ts";
import { Aurora } from "../../generation/aurora.ts";
import { registerMediaRenderers } from "../../previews/cards/mediaRenderer.ts";
import { InlinePlayback } from "../../previews/controls/InlinePlayback.ts";
import { createPreviewService } from "../../previews/service.ts";
import { general, useSettings } from "../../settings/store.ts";
import { createCommands } from "./commands.ts";
import { createDisposalScope } from "./disposal.ts";
import { attachDissolve, type DissolveHolder, hookRenderer } from "./dissolve/wire.ts";
import { createEmitter } from "./emitter.ts";
import { type ExportApp, exportCanvasPng } from "./exportPng.ts";
import { attachMediaLabels } from "./labels.ts";
import { wirePointer } from "./pointer.ts";
import { beginNodeRename } from "./rename.ts";
import { textTheme } from "./theme.ts";
import { motion as tidy } from "./tidyMotion.ts";
import { forwardWheel } from "./wheel.ts";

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
  const dissolve: DissolveHolder = {};
  const service = createPreviewService(host);
  let media: ReturnType<typeof registerMediaRenderers> | undefined;
  let activeBoard: PixiBoard | undefined;
  const scope = createDisposalScope();
  const aurora = new Aurora();
  scope.defer(() => service.destroy());
  scope.defer(() => media?.destroy());
  scope.defer(async () => {
    if (activeBoard) await activeBoard.destroy();
    else app?.destroy?.(true, { children: true });
  });
  try {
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
      rendererFactory: (options) => {
        const renderer = new PixiBoardRenderer({
          ...options,
          applicationFactory: async () => {
            app = await factory();
            return app;
          },
        });
        hookRenderer(renderer, dissolve);
        const registry =
          options.registry ?? (renderer as unknown as { registry: unknown }).registry;
        media = registerMediaRenderers(registry as never, service, {
          host,
          aurora,
          onInfo: (id, patch) => {
            const node = activeBoard?.nodes.get(id);
            if (!activeBoard || !node) return;
            const props =
              node.props && typeof node.props === "object" && !Array.isArray(node.props)
                ? node.props
                : {};
            activeBoard.transaction(
              "Preview metadata",
              () => activeBoard?.nodes.update(id, { props: { ...props, ...patch } }),
              { origin: "ui", recordHistory: false },
            );
          },
        });
        return renderer;
      },
    });
    activeBoard = board;
    await board.ready;
    if (app?.canvas instanceof HTMLCanvasElement) host.append(app.canvas);
    // The workbench can resize after the window resize event, including sidebar changes.
    const resizeRenderer = new ResizeObserver(() => {
      (app as { resize?: () => void } | undefined)?.resize?.();
    });
    resizeRenderer.observe(host);
    scope.defer(() => resizeRenderer.disconnect());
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
    if (app) scope.defer(attachDissolve(board, app, dissolve));
    scope.defer(board.on("viewport:change", applyViewport));
    if (app) scope.defer(aurora.attach(app as never, () => tidy.nodes));
    scope.defer(board.on("viewport:change", aurora.viewportChanged));
    applyViewport();
    const selection = attachSelectionOverlay(board, {
      container: overlay,
      groupBoxPadding: 0,
      nodeOutlines: "single",
      exitDuration: 200,
    });
    scope.defer(() => selection.destroy());
    const handles = document.createElement("div");
    handles.className = "handle-overlay";
    overlay.append(handles);
    scope.defer(() => handles.remove());
    const transformer = attachDomTransformer(board, {
      overlay: handles,
      surface: host,
      handles: ["nw", "ne", "se", "sw"],
      size: 9,
      exitDuration: 160,
    });
    scope.defer(() => transformer.destroy());
    const grid = attachGrid(board, { container: host, mode: general().grid });
    scope.defer(() => grid.destroy());
    const snaps = { nodes: "bounds", grid: "grid", none: "none" } as const;
    const applyGeneral = () => {
      const settings = general();
      grid.setMode(settings.grid);
      board.snapping.configure({ mode: snaps[settings.snap] });
      board.motion.set(settings.motion);
    };
    applyGeneral();
    scope.defer(
      useSettings.subscribe((state, previous) => {
        if (state.general !== previous.general) applyGeneral();
      }),
    );
    const guides = attachSnapGuides(board, { container: overlay });
    scope.defer(() => guides.destroy());
    const editor = attachTextEditor(board, {
      container: text,
      ariaLabel: translate("editor.label"),
      className: "sky-inline-note-editor",
    });
    scope.defer(() => editor.destroy());
    const linkDrops = createEmitter<ConnectionDropInfo>();
    const connections = await attachConnections(board, {
      surface: host,
      overlay,
      enabled: true,
      persistSettings: false,
      exitDuration: 160,
      animation: { reveal: 0, retract: 0 },
      onDropOnEmpty: linkDrops.emit,
    });
    scope.defer(() => connections.destroy());
    const wheelToCanvas = forwardWheel(host);
    const wheelAtPort = (event: WheelEvent) => {
      if (event.target instanceof Element && event.target.closest(".pixiboard-connection-port"))
        wheelToCanvas(event);
    };
    overlay.addEventListener("wheel", wheelAtPort, { passive: false });
    scope.defer(() => overlay.removeEventListener("wheel", wheelAtPort));
    const labelHost = document.createElement("div");
    labelHost.className = "media-overlay";
    overlay.append(labelHost);
    scope.defer(() => labelHost.remove());
    const labels = attachMediaLabels(board, labelHost, host);
    scope.defer(() => labels.destroy());
    board.text.setTheme(textTheme(host));
    const themeObserver = new MutationObserver(() => board.text.setTheme(textTheme(host)));
    for (const target of [document.body, document.documentElement])
      themeObserver.observe(target, { attributes: true });
    scope.defer(() => themeObserver.disconnect());
    const playback = new InlinePlayback(board, overlay, wheelToCanvas, service);
    scope.defer(() => playback.destroy());
    const rename = (id: string) => beginNodeRename(board, overlay, labelHost, id, () => {});
    const commands = createCommands(board, editor, host, rename, connections);
    scope.defer(() => commands.destroy());
    const offPointer = wirePointer(board, host, editor);
    scope.defer(offPointer);
    return {
      board,
      host,
      service,
      playback,
      commands,
      editor,
      connections,
      onLinkDrop: linkDrops.on,
      materialize: (ids: string[]) => dissolve.current?.materializeNodes(ids),
      rename,
      exportPng: (name: string) => exportCanvasPng(app as ExportApp | undefined, board, host, name),
      destroy: () => scope.destroy(),
    };
  } catch (error) {
    await scope.destroy().catch(() => undefined);
    throw error;
  }
}
export type BoardEngine = Awaited<ReturnType<typeof createEngine>>;
