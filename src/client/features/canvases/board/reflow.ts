import type { PixiBoard } from "pixiboardjs";
import type { BoardDocument } from "pixiboardjs/core";
import { type TidyNodeLike, tidyLayout } from "../../../../shared/board/tidy.ts";
import type { PreviewService } from "../../previews/cards/types.ts";
import { fitArea } from "./editing.ts";
import { mediaPatch, previewInfo } from "./settle.ts";

import { fitUncovered, uncoveredWidth } from "./viewport.ts";

type Point = { x: number; y: number };

/**
 * Lay out a freshly imported batch with the same algorithm as "Tidy" (Cindy's `reflow`): one
 * near-square block sized to the visible area, every node's top-left on the grid, rows leaving
 * room for the name labels. The block starts at the drop point (or, without one, where the
 * server first put the batch). Outside undo history, so Undo never half-undoes an import.
 */
export function reflow(board: PixiBoard, ids: string[], host: HTMLElement, anchor?: Point) {
  const nodes = ids.flatMap((id) => board.nodes.get(id) ?? []);
  const moves = importPositions(nodes, host, anchor);
  if (moves.length === 0) return;
  board.transaction(
    "Arrange imported",
    () => {
      for (const move of moves) board.nodes.update(move.id, { x: move.x, y: move.y });
    },
    { origin: "ui", recordHistory: false } as never,
  );
}

function importPositions(nodes: TidyNodeLike[], host: HTMLElement, anchor?: Point) {
  if (nodes.length < 2) return [];
  const { placed, step } = tidyLayout(nodes, fitArea(host));
  const from = anchor ?? {
    x: Math.min(...nodes.map((node) => node.x)),
    y: Math.min(...nodes.map((node) => node.y)),
  };
  const origin = { x: Math.round(from.x / step) * step, y: Math.round(from.y / step) * step };
  return placed.map((p) => ({ id: p.id, x: origin.x + p.x, y: origin.y + p.y }));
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
  const safe = {
    left: 64,
    top: 64,
    right: uncoveredWidth(host) - 24,
    bottom: host.clientHeight - 40,
  };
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
  fitUncovered(board, ids, host);
}

/** Warm previews and finish geometry before the visible board receives the imported batch. */
export async function stageImported(
  document: BoardDocument,
  service: Pick<PreviewService, "acquireTexture" | "knownInfo">,
  ids: string[],
  host: HTMLElement,
  options: { at?: Point; onSettled?: (done: number, total: number) => void } = {},
): Promise<BoardDocument> {
  const imported = new Set(ids);
  const batch = document.nodes.filter((node) => imported.has(node.id));
  if (!batch.length) return document;
  let done = 0;
  const settled = await Promise.all(
    batch.map(async (node) => {
      try {
        const info = await previewInfo(node, service);
        return { ...node, ...mediaPatch(node, info) };
      } finally {
        options.onSettled?.(++done, batch.length);
      }
    }),
  );
  const positions = new Map(
    importPositions(settled, host, options.at).map((move) => [move.id, move]),
  );
  const final = new Map(settled.map((node) => [node.id, { ...node, ...positions.get(node.id) }]));
  return { ...document, nodes: document.nodes.map((node) => final.get(node.id) ?? node) };
}
