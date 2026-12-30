// Source: Cindy sky-canvas board/editing.ts + tidy.ts (MIT), adapted to DSH chrome.
import type { PixiBoard } from "pixiboardjs";
import { planTidyMoves } from "../../../../shared/board/tidy.ts";
import { animateMoves } from "./tidyMotion.ts";
import { fitUncovered, uncoveredWidth, zoomBy } from "./viewport.ts";

export const fitArea = (host: HTMLElement) => {
  const pad = 40;
  return {
    x: pad,
    y: 64,
    width: Math.max(80, uncoveredWidth(host) - pad * 2),
    height: Math.max(80, host.clientHeight - 64 - pad),
  };
};
export const nudgeStep = (shift: boolean) => (shift ? 10 : 1);
export function nudgeSelection(board: PixiBoard, dx: number, dy: number) {
  const ids = board.selection.get();
  if (!ids.length) return;
  board.transaction(
    "Nudge",
    () => {
      const moving = new Set(ids);
      for (const id of ids) {
        if (board.nodes.get(id)?.type === "frame") {
          for (const child of board.nodes.childrenOf(id)) moving.add(child.id);
        }
      }
      for (const id of moving) {
        const node = board.nodes.get(id);
        if (node && !node.locked) board.nodes.update(id, { x: node.x + dx, y: node.y + dy });
      }
    },
    { origin: "ui" },
  );
}
export function zoomAtCenter(board: PixiBoard, host: HTMLElement, factor: number) {
  zoomBy(board, { x: uncoveredWidth(host) / 2, y: host.clientHeight / 2 }, factor);
}
export function resetZoom(board: PixiBoard, host: HTMLElement) {
  zoomAtCenter(board, host, 1 / board.viewport.get().scale);
}
/** 整理画布或指定创作流（选中 ≥2 个时只整理选中的）；返回移动了几个节点，同时将视口移到排版后的内容中心 */
export function tidyBoard(board: PixiBoard, host: HTMLElement, frameId?: string): number {
  const selected = board.selection.get();
  const moves = planTidyMoves(board.nodes.list(), {
    frameId,
    targetIds: frameId ? undefined : selected.length >= 2 ? selected : undefined,
    edges: board.connections.list().map((c) => ({ source: c.source, target: c.target })),
    area: fitArea(host),
  });
  if (!moves.length) return 0;
  const commit = () =>
    board.transaction(
      "Tidy",
      () => {
        for (const move of moves) board.nodes.update(move.id, { x: move.to.x, y: move.to.y });
      },
      { origin: "ui" },
    );
  const ids = frameId
    ? [frameId, ...moves.map((m) => m.id)]
    : selected.length >= 2
      ? selected
      : board.nodes.list().map((node) => node.id);
  const animation = animateMoves(board, moves, commit);
  if (board.motion.reduced()) {
    void animation.then(() => fitUncovered(board, ids, host));
  } else {
    const positions = new Map(moves.map(({ id, to }) => [id, to]));
    void fitUncovered(board, ids, host, { positions });
  }
  return moves.length;
}
/** 保持宽度、按导入时的固有比例恢复高度；绕视觉中心修正位置 */
export function restoreAspectRatio(board: PixiBoard, id: string): boolean {
  const n = board.nodes.get(id);
  const props = (n?.props ?? {}) as Record<string, unknown>;
  const iw = Number(props.intrinsicWidth),
    ih = Number(props.intrinsicHeight);
  if (!n || !(iw > 0 && ih > 0)) return false;
  const width = n.width,
    height = (n.width * ih) / iw;
  if (Math.abs(height - n.height) < 0.5) return false;
  const cos = Math.cos(n.rotation),
    sin = Math.sin(n.rotation);
  const cx = n.x + (cos * n.width - sin * n.height) / 2,
    cy = n.y + (sin * n.width + cos * n.height) / 2;
  board.transaction(
    "Restore imported aspect ratio",
    () =>
      board.nodes.update(id, {
        width,
        height,
        x: cx - (cos * width - sin * height) / 2,
        y: cy - (sin * width + cos * height) / 2,
      }),
    { origin: "ui" },
  );
  return true;
}
