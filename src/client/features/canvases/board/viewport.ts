import type { PixiBoard } from "pixiboardjs";
import { type BoardDocument, mergeBounds, type Point, rotatedRectBounds } from "pixiboardjs/core";

/** Zoom range the board accepts. Outside it the grid and labels degenerate and the page spins. */
export const MIN_SCALE = 0.02;
export const MAX_SCALE = 16;

const usable = (view?: BoardDocument["viewport"]) =>
  !!view && view.scale >= MIN_SCALE && view.scale <= MAX_SCALE;

/**
 * Drop a saved view the board cannot render. Loading a document applies its viewport at once,
 * so a degenerate one (scale 0.00025) must be removed *before* load, not corrected after.
 */
export function withUsableViewport(saved: BoardDocument): BoardDocument {
  if (!saved.viewport || usable(saved.viewport)) return saved;
  const { viewport: _unusable, ...rest } = saved;
  return rest as BoardDocument;
}

/** Zoom by `factor` around a screen point, never leaving [MIN_SCALE, MAX_SCALE]. */
export function zoomBy(board: PixiBoard, at: { x: number; y: number }, factor: number) {
  const scale = board.viewport.get().scale;
  const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale * factor));
  if (next !== scale) board.viewport.zoomAt(at, next / scale);
}

/** Restore the saved view; a missing or unusable one (stale data) falls back to showing everything. */
export function restoreViewport(board: PixiBoard, saved: BoardDocument) {
  if (usable(saved.viewport)) board.viewport.set(saved.viewport as never);
  else if (saved.nodes.length) board.viewport.fitNodes(saved.nodes.map((node) => node.id));
}

/** The renderer spans the workbench. Reserve the area covered by the floating transcript for fits. */
export function uncoveredWidth(host: HTMLElement) {
  const panel = host
    .closest?.("section[data-sky-workbench]")
    ?.querySelector("[data-sky-chat]:not([inert])");
  if (!panel?.getClientRects().length) return host.clientWidth;
  return Math.max(1, panel.getBoundingClientRect().left - host.getBoundingClientRect().left);
}

export function fitUncovered(
  board: PixiBoard,
  ids: string[],
  host: HTMLElement,
  animation?: { signal?: AbortSignal; positions?: ReadonlyMap<string, Point> },
) {
  const width = uncoveredWidth(host);
  if (width >= host.clientWidth && (!animation || board.motion.reduced())) {
    board.viewport.fitNodes(ids);
    return;
  }
  const nodes = ids.flatMap((id) => board.nodes.get(id) ?? []);
  const bounds = mergeBounds(
    nodes
      .filter((node) => node.visible !== false)
      .map((node) => {
        const position = animation?.positions?.get(node.id);
        return rotatedRectBounds(position ? { ...node, ...position } : node);
      }),
  );
  if (!bounds) return;
  const height = host.clientHeight;
  const padding = Math.min(72, width / 4, height / 4);
  const scale = Math.min(
    1,
    (width - padding * 2) / Math.max(bounds.maxX - bounds.minX, 1),
    (height - padding * 2) / Math.max(bounds.maxY - bounds.minY, 1),
  );
  if (scale <= 0) return;
  const targetScale = Math.max(scale, MIN_SCALE);
  const target = {
    scale: targetScale,
    offset: {
      x: (width - (bounds.minX + bounds.maxX) * targetScale) / 2,
      y: (height - (bounds.minY + bounds.maxY) * targetScale) / 2,
    },
  };
  if (animation)
    return board.viewport.animateTo(target, {
      duration: 460,
      easing: (t) => 1 - (1 - t) ** 3,
      signal: animation.signal,
    }).finished;
  board.viewport.set(target);
}
