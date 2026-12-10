import type { PixiBoard } from "pixiboardjs";
import type { BoardDocument } from "pixiboardjs/core";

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
