import type { PixiBoard } from "pixiboardjs";
import { tidyLayout } from "../../../../shared/board/tidy.ts";
import type { PreviewService } from "../../previews/cards/types.ts";
import { fitArea } from "./editing.ts";
import { settleNodes } from "./settle.ts";

type Point = { x: number; y: number };

/**
 * Lay out a freshly imported batch with the same algorithm as "Tidy" (Cindy's `reflow`): one
 * near-square block sized to the visible area, every node's top-left on the grid, rows leaving
 * room for the name labels. The block starts at the drop point (or, without one, where the
 * server first put the batch). Outside undo history, so Undo never half-undoes an import.
 */
export function reflow(board: PixiBoard, ids: string[], host: HTMLElement, anchor?: Point) {
  const nodes = ids.flatMap((id) => board.nodes.get(id) ?? []);
  if (nodes.length < 2) return;
  const { placed, step } = tidyLayout(nodes, fitArea(host));
  const from = anchor ?? {
    x: Math.min(...nodes.map((node) => node.x)),
    y: Math.min(...nodes.map((node) => node.y)),
  };
  const origin = { x: Math.round(from.x / step) * step, y: Math.round(from.y / step) * step };
  const moves = placed
    .map((p) => ({ id: p.id, x: origin.x + p.x, y: origin.y + p.y }))
    .filter((move) => {
      const node = board.nodes.get(move.id);
      return node && (Math.abs(node.x - move.x) > 0.5 || Math.abs(node.y - move.y) > 0.5);
    });
  if (!moves.length) return;
  board.transaction(
    "Arrange imported",
    () => {
      for (const move of moves) board.nodes.update(move.id, { x: move.x, y: move.y });
    },
    { origin: "ui", recordHistory: false } as never,
  );
}

/**
 * Bring the new nodes fully into the safe area (clear of the toolbar): pan only when they fit
 * at the current zoom, zoom out only when they do not.
 */
export function revealNodes(board: PixiBoard, ids: string[], host: HTMLElement) {
  const nodes = ids.flatMap((id) => board.nodes.get(id) ?? []);
  if (!nodes.length) return;
  const minX = Math.min(...nodes.map((n) => n.x));
  const minY = Math.min(...nodes.map((n) => n.y));
  const maxX = Math.max(...nodes.map((n) => n.x + n.width));
  const maxY = Math.max(...nodes.map((n) => n.y + n.height));
  const safe = { left: 64, top: 64, right: host.clientWidth - 24, bottom: host.clientHeight - 40 };
  const a = board.viewport.toScreen({ x: minX, y: minY });
  const b = board.viewport.toScreen({ x: maxX, y: maxY });
  if (a.x >= safe.left && a.y >= safe.top && b.x <= safe.right && b.y <= safe.bottom) return;
  if (b.x - a.x <= safe.right - safe.left && b.y - a.y <= safe.bottom - safe.top) {
    board.viewport.panBy(
      (safe.left + safe.right) / 2 - (a.x + b.x) / 2,
      (safe.top + safe.bottom) / 2 - (a.y + b.y) / 2,
    );
    return;
  }
  board.viewport.fitNodes(ids);
}

/** Arrange, select and reveal what an import or "place in canvas" just added. */
export function settleImported(board: PixiBoard, ids: string[], host: HTMLElement, at?: Point) {
  reflow(board, ids, host, at);
  const present = ids.filter((id) => board.nodes.get(id));
  board.selection.set(present);
  revealNodes(board, present, host);
}

/**
 * Everything an import does once its nodes exist (Cindy's order): warm previews and fix shapes
 * from the real content, lay out, select, reveal. `onSettled(done, total)` drives progress.
 */
export async function arrangeImported(
  board: PixiBoard,
  service: Pick<PreviewService, "acquireTexture" | "knownInfo">,
  ids: string[],
  host: HTMLElement,
  options: { at?: Point; onSettled?: (done: number, total: number) => void } = {},
) {
  let done = 0;
  await settleNodes(board, service, ids, () => options.onSettled?.(++done, ids.length));
  settleImported(board, ids, host, options.at);
  board.focus();
}
