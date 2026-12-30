import type { Aurora } from "../../generation/aurora.ts";
import { processing } from "../../generation/renderer.ts";
import { effectiveMediaKind } from "../controls/media-utils.ts";
import type { CardTheme } from "./theme.ts";
import type { Display, MediaNode, View } from "./types.ts";

type RendererContext = {
  invalidate(): void;
  display: { createContainer(): Display };
};

type MediaRenderer = {
  create(node: MediaNode, ctx: RendererContext): View;
  update(view: View, node: MediaNode, ctx: RendererContext): void;
  destroy(view: View): void;
};

type ProcessingView = {
  displayObject: Display;
  statusView: { displayObject: Display };
  mediaKind?: string;
  mediaView?: View;
};

const localOf = (node: MediaNode) => ({ ...node, x: 0, y: 0, rotation: 0, zIndex: 0 });

const shouldShowStatus = (node: MediaNode, kind?: string) => {
  if (!kind) return true;
  const status = String(node.props?.status ?? "idle");
  return ["submitting", "running", "failed", "retry", "unknown"].includes(status);
};

type StatusRenderer = {
  create(node: MediaNode, ctx: RendererContext): { displayObject: Display };
  update(view: { displayObject: Display }, node: MediaNode): void;
  destroy(view: { displayObject: Display }): void;
};

export function processingCard(
  rendererFor: (kind: string) => MediaRenderer | undefined,
  theme: CardTheme,
  aurora: Aurora,
  createStatus: (theme: CardTheme, aurora: Aurora) => StatusRenderer = processing as never,
) {
  const statusRenderer = createStatus(theme, aurora);

  const sync = (view: ProcessingView, node: MediaNode, ctx: RendererContext) => {
    const root = view.displayObject;
    root.x = node.x;
    root.y = node.y;
    root.rotation = node.rotation ?? 0;
    root.zIndex = node.zIndex ?? 0;
    root.visible = node.visible !== false;

    const local = localOf(node);
    const kind = effectiveMediaKind(node);
    if (kind !== view.mediaKind) {
      if (view.mediaView && view.mediaKind) {
        root.removeChild?.(view.mediaView.displayObject);
        rendererFor(view.mediaKind)?.destroy(view.mediaView);
      }
      view.mediaKind = undefined;
      view.mediaView = undefined;
      const renderer = kind ? rendererFor(kind) : undefined;
      if (kind && renderer) {
        view.mediaKind = kind;
        view.mediaView = renderer.create(local, ctx);
        if (typeof root.addChildAt === "function") root.addChildAt(view.mediaView.displayObject, 0);
        else root.addChild?.(view.mediaView.displayObject);
      }
    } else if (kind && view.mediaView) {
      rendererFor(kind)?.update(view.mediaView, local, ctx);
    }

    statusRenderer.update(view.statusView as never, local);
    view.statusView.displayObject.visible = shouldShowStatus(node, kind);
  };

  return {
    create(node: MediaNode, ctx: RendererContext): ProcessingView {
      const displayObject = ctx.display.createContainer();
      const statusView = statusRenderer.create(localOf(node), ctx);
      displayObject.addChild?.(statusView.displayObject);
      const view: ProcessingView = { displayObject, statusView };
      sync(view, node, ctx);
      return view;
    },
    update(view: ProcessingView, node: MediaNode, ctx: RendererContext) {
      sync(view, node, ctx);
    },
    destroy(view: ProcessingView) {
      if (view.mediaView && view.mediaKind) {
        view.displayObject.removeChild?.(view.mediaView.displayObject);
        rendererFor(view.mediaKind)?.destroy(view.mediaView);
      }
      view.displayObject.removeChild?.(view.statusView.displayObject);
      statusRenderer.destroy(view.statusView as never);
      view.displayObject.destroy?.({ children: false });
    },
  };
}
